import { readFile } from "node:fs/promises";

/**
 * 最小只读 SQLite 文件读取器。
 *
 * Electron 的 Node 没有 node:sqlite，仓库也没有 SQLite 依赖；为扫描
 * OpenCode 的 opencode.db 引入原生模块会拖累打包。这里只实现读取
 * 所需子集：表 btree 全表扫描、record 解码、overflow 页、WAL 回放
 * （取每页最新帧）。永不写文件；损坏/不支持的库抛错由调用方降级。
 * 仅支持 UTF-8 文本编码（OpenCode 默认）。
 */

export type SqliteValue = null | number | bigint | string | Uint8Array;

export interface SqliteTable {
	name: string;
	rootPage: number;
	columns: string[];
}

export class SqliteReadonlyDatabase {
	private readonly pageSize: number;
	private readonly pages: Map<number, Buffer>;
	private readonly usableSize: number;

	private constructor(pageSize: number, pages: Map<number, Buffer>, reservedSpace: number) {
		this.pageSize = pageSize;
		this.pages = pages;
		this.usableSize = pageSize - reservedSpace;
	}

	static async open(path: string): Promise<SqliteReadonlyDatabase> {
		const file = await readFile(path);
		if (file.length < 100 || file.toString("latin1", 0, 16) !== "SQLite format 3\0") {
			throw new Error("Not a SQLite database file.");
		}
		const pageSizeRaw = file.readUInt16BE(16);
		const pageSize = pageSizeRaw === 1 ? 65536 : pageSizeRaw;
		const reservedSpace = file[20] ?? 0;
		const encoding = file.readUInt32BE(56);
		if (encoding !== 1) throw new Error(`Unsupported SQLite text encoding ${encoding}.`);
		const pages = new Map<number, Buffer>();
		for (let offset = 0, page = 1; offset + pageSize <= file.length; offset += pageSize, page++) {
			pages.set(page, file.subarray(offset, offset + pageSize));
		}
		// WAL 回放：未 checkpoint 的最新页在 -wal 里，不读会漏掉最近会话。
		try {
			const wal = await readFile(`${path}-wal`);
			applyWalFrames(wal, pageSize, pages);
		} catch {
			// 无 WAL 或读不到时按主文件读。
		}
		return new SqliteReadonlyDatabase(pageSize, pages, reservedSpace);
	}

	tables(): SqliteTable[] {
		const tables: SqliteTable[] = [];
		for (const row of this.scanTable(1)) {
			const [type, name, , rootPage, sql] = row.values;
			if (type !== "table" || typeof name !== "string" || typeof rootPage !== "number" || rootPage <= 0) continue;
			tables.push({
				name,
				rootPage,
				columns: typeof sql === "string" ? parseColumnNames(sql) : [],
			});
		}
		return tables;
	}

	/** 全表扫描，返回列名→值对象（列名未知时用 col<N>）。 */
	rows(table: SqliteTable): Record<string, SqliteValue>[] {
		return this.scanTable(table.rootPage).map(({ rowid, values }) => {
			const record: Record<string, SqliteValue> = {};
			values.forEach((value, index) => {
				record[table.columns[index] ?? `col${index}`] = value;
			});
			// INTEGER PRIMARY KEY 列在 record 里存 NULL，真实值是 rowid。
			const pkIndex = table.columns.findIndex((column) => column.endsWith("__rowid_pk__"));
			if (pkIndex >= 0) {
				const name = (table.columns[pkIndex] as string).replace(/__rowid_pk__$/, "");
				record[name] = rowid;
				delete record[table.columns[pkIndex] as string];
			}
			return record;
		});
	}

	private scanTable(rootPage: number): { rowid: number; values: SqliteValue[] }[] {
		const out: { rowid: number; values: SqliteValue[] }[] = [];
		const visited = new Set<number>();
		const walk = (pageNumber: number): void => {
			if (visited.has(pageNumber)) return;
			visited.add(pageNumber);
			const page = this.pages.get(pageNumber);
			if (!page) return;
			const headerOffset = pageNumber === 1 ? 100 : 0;
			const type = page[headerOffset];
			if (type !== 0x05 && type !== 0x0d) return;
			const cellCount = page.readUInt16BE(headerOffset + 3);
			const cellPointerArray = headerOffset + (type === 0x05 ? 12 : 8);
			for (let i = 0; i < cellCount; i++) {
				const cellOffset = page.readUInt16BE(cellPointerArray + i * 2);
				if (type === 0x05) {
					walk(page.readUInt32BE(cellOffset));
				} else {
					const cell = this.readTableLeafCell(page, cellOffset);
					if (cell) out.push(cell);
				}
			}
			if (type === 0x05) walk(page.readUInt32BE(headerOffset + 8));
		};
		walk(rootPage);
		return out.sort((a, b) => a.rowid - b.rowid);
	}

	private readTableLeafCell(page: Buffer, offset: number): { rowid: number; values: SqliteValue[] } | undefined {
		let cursor = offset;
		const payloadLength = readVarint(page, cursor);
		cursor += payloadLength.bytes;
		const rowid = readVarint(page, cursor);
		cursor += rowid.bytes;
		const total = payloadLength.value;
		// 表叶页本地载荷上限（SQLite 文件格式规范）。
		const maxLocal = this.usableSize - 35;
		let payload: Buffer;
		if (total <= maxLocal) {
			payload = page.subarray(cursor, cursor + total);
		} else {
			const minLocal = Math.floor(((this.usableSize - 12) * 32) / 255) - 23;
			let local = minLocal + ((total - minLocal) % (this.usableSize - 4));
			if (local > maxLocal) local = minLocal;
			const parts: Buffer[] = [page.subarray(cursor, cursor + local)];
			let overflowPage = page.readUInt32BE(cursor + local);
			let remaining = total - local;
			const guard = new Set<number>();
			while (overflowPage !== 0 && remaining > 0 && !guard.has(overflowPage)) {
				guard.add(overflowPage);
				const overflow = this.pages.get(overflowPage);
				if (!overflow) break;
				// overflow 页：前 4 字节是下一页号，其后才是载荷。
				const take = Math.min(remaining, this.usableSize - 4);
				parts.push(overflow.subarray(4, 4 + take));
				remaining -= take;
				overflowPage = remaining > 0 ? overflow.readUInt32BE(0) : 0;
			}
			payload = Buffer.concat(parts);
		}
		return { rowid: rowid.value, values: decodeRecord(payload) };
	}
}

function applyWalFrames(wal: Buffer, pageSize: number, pages: Map<number, Buffer>): void {
	if (wal.length < 32) return;
	const magic = wal.readUInt32BE(0);
	if (magic !== 0x377f0682 && magic !== 0x377f0683) return;
	const walPageSize = wal.readUInt32BE(8);
	if (walPageSize !== pageSize) return;
	const frameSize = 24 + pageSize;
	// 只应用到最后一个 commit 帧为止，避免读到未提交事务的半截页。
	let lastCommitEnd = 32;
	for (let offset = 32; offset + frameSize <= wal.length; offset += frameSize) {
		const commitSize = wal.readUInt32BE(offset + 4);
		if (commitSize !== 0) lastCommitEnd = offset + frameSize;
	}
	for (let offset = 32; offset + frameSize <= lastCommitEnd; offset += frameSize) {
		const pageNumber = wal.readUInt32BE(offset);
		if (pageNumber > 0) pages.set(pageNumber, wal.subarray(offset + 24, offset + 24 + pageSize));
	}
}

function readVarint(buffer: Buffer, offset: number): { value: number; bytes: number } {
	let value = 0;
	for (let i = 0; i < 9; i++) {
		const byte = buffer[offset + i] ?? 0;
		if (i === 8) {
			value = value * 256 + byte;
			return { value, bytes: 9 };
		}
		value = value * 128 + (byte & 0x7f);
		if ((byte & 0x80) === 0) return { value, bytes: i + 1 };
	}
	return { value, bytes: 9 };
}

function decodeRecord(payload: Buffer): SqliteValue[] {
	if (payload.length === 0) return [];
	const headerLength = readVarint(payload, 0);
	const serialTypes: number[] = [];
	let cursor = headerLength.bytes;
	while (cursor < headerLength.value) {
		const serial = readVarint(payload, cursor);
		serialTypes.push(serial.value);
		cursor += serial.bytes;
	}
	let offset = headerLength.value;
	return serialTypes.map((serial) => {
		const size = serialTypeSize(serial);
		const slice = payload.subarray(offset, offset + size);
		offset += size;
		return decodeValue(serial, slice);
	});
}

function serialTypeSize(serial: number): number {
	switch (serial) {
		case 0:
		case 8:
		case 9:
		case 12:
			return 0;
		case 1:
			return 1;
		case 2:
			return 2;
		case 3:
			return 3;
		case 4:
			return 4;
		case 5:
			return 6;
		case 6:
		case 7:
			return 8;
		case 10:
		case 11:
			return 0;
		default:
			return serial >= 13 ? Math.floor((serial - 13) / 2) : Math.floor((serial - 12) / 2);
	}
}

function decodeValue(serial: number, slice: Buffer): SqliteValue {
	switch (serial) {
		case 0:
		case 10:
		case 11:
			return null;
		case 8:
			return 0;
		case 9:
			return 1;
		case 7:
			return slice.length === 8 ? slice.readDoubleBE(0) : null;
		case 1:
		case 2:
		case 3:
		case 4:
		case 5:
		case 6: {
			let value = 0n;
			for (const byte of slice) value = (value << 8n) | BigInt(byte);
			const bits = BigInt(slice.length * 8);
			if (slice.length > 0 && (slice[0] as number) & 0x80) value -= 1n << bits;
			return value >= BigInt(Number.MIN_SAFE_INTEGER) && value <= BigInt(Number.MAX_SAFE_INTEGER)
				? Number(value)
				: value;
		}
		default:
			if (serial >= 13 && serial % 2 === 1) return slice.toString("utf8");
			return new Uint8Array(slice);
	}
}

/** 从 CREATE TABLE 提取列名顺序；INTEGER PRIMARY KEY 列标记 __rowid_pk__ 占位后还原。 */
function parseColumnNames(sql: string): string[] {
	const open = sql.indexOf("(");
	const close = sql.lastIndexOf(")");
	if (open < 0 || close <= open) return [];
	const body = sql.slice(open + 1, close);
	const parts: string[] = [];
	let depth = 0;
	let current = "";
	let inQuote: string | undefined;
	for (const char of body) {
		if (inQuote) {
			current += char;
			if (char === inQuote) inQuote = undefined;
			continue;
		}
		if (char === "'" || char === '"' || char === "`") inQuote = char;
		else if (char === "(") depth++;
		else if (char === ")") depth--;
		if (char === "," && depth === 0) {
			parts.push(current);
			current = "";
		} else {
			current += char;
		}
	}
	if (current.trim()) parts.push(current);
	const columns: string[] = [];
	for (const part of parts) {
		const trimmed = part.trim();
		const first = trimmed.split(/\s+/)[0]?.replace(/^["`[]|["`\]]$/g, "") ?? "";
		if (!first || /^(PRIMARY|UNIQUE|CHECK|FOREIGN|CONSTRAINT)$/i.test(first)) continue;
		columns.push(/INTEGER\s+PRIMARY\s+KEY/i.test(trimmed) ? `${first}__rowid_pk__` : first);
	}
	return columns;
}
