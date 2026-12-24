/**
 * 能力条目「下载为文件」：有安装包直链的条目直接下包；其余（技能/MCP/组合包/主题）
 * 按源码目录坐标现场打包 zip——技能 zip 含 SKILL.md，可在客户端「导入技能压缩包」安装。
 * zip 用 store（不压缩）方式在浏览器内生成，不引第三方库。
 */
import type { MarketItem } from "./marketplace-data";

const CRC_TABLE = (() => {
	const table = new Uint32Array(256);
	for (let n = 0; n < 256; n++) {
		let c = n;
		for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
		table[n] = c >>> 0;
	}
	return table;
})();

export function crc32(bytes: Uint8Array): number {
	let crc = 0xffffffff;
	for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
	return (crc ^ 0xffffffff) >>> 0;
}

export interface ZipEntry {
	name: string;
	data: Uint8Array;
}

/** store 方式 zip：本地头 + 中央目录，文件名 UTF-8。 */
export function buildZip(entries: ZipEntry[]): Blob {
	const encoder = new TextEncoder();
	const chunks: Uint8Array[] = [];
	const central: Uint8Array[] = [];
	let offset = 0;
	for (const entry of entries) {
		const name = encoder.encode(entry.name);
		const crc = crc32(entry.data);
		const local = new DataView(new ArrayBuffer(30));
		local.setUint32(0, 0x04034b50, true);
		local.setUint16(4, 20, true);
		local.setUint16(6, 0x0800, true); // UTF-8 文件名
		local.setUint16(8, 0, true); // store
		local.setUint32(14, crc, true);
		local.setUint32(18, entry.data.length, true);
		local.setUint32(22, entry.data.length, true);
		local.setUint16(26, name.length, true);
		chunks.push(new Uint8Array(local.buffer), name, entry.data);

		const dir = new DataView(new ArrayBuffer(46));
		dir.setUint32(0, 0x02014b50, true);
		dir.setUint16(4, 20, true);
		dir.setUint16(6, 20, true);
		dir.setUint16(8, 0x0800, true);
		dir.setUint32(16, crc, true);
		dir.setUint32(20, entry.data.length, true);
		dir.setUint32(24, entry.data.length, true);
		dir.setUint16(28, name.length, true);
		dir.setUint32(42, offset, true);
		central.push(new Uint8Array(dir.buffer), name);
		offset += 30 + name.length + entry.data.length;
	}
	const centralSize = central.reduce((sum, chunk) => sum + chunk.length, 0);
	const end = new DataView(new ArrayBuffer(22));
	end.setUint32(0, 0x06054b50, true);
	end.setUint16(8, entries.length, true);
	end.setUint16(10, entries.length, true);
	end.setUint32(12, centralSize, true);
	end.setUint32(16, offset, true);
	return new Blob([...chunks, ...central, new Uint8Array(end.buffer)] as BlobPart[], {
		type: "application/zip",
	});
}

const MAX_SOURCE_BYTES = 64 * 1024 * 1024;

/** 拉源码目录全部文件打包 zip；条目根目录即 zip 根（技能导入要求 SKILL.md 在包内）。 */
export async function downloadSourceZip(item: MarketItem): Promise<{ blob: Blob; filename: string }> {
	const source = item.source;
	if (!source) throw new Error("no source");
	const treeRes = await fetch(
		`https://api.github.com/repos/aicentos/${source.repo}/git/trees/${source.ref}?recursive=1`,
	);
	if (!treeRes.ok) throw new Error(`HTTP ${treeRes.status}`);
	const tree = (await treeRes.json()) as {
		tree?: { path: string; type: string; size?: number }[];
		truncated?: boolean;
	};
	const prefix = `${source.path}/`;
	const files = (tree.tree ?? []).filter((entry) => entry.type === "blob" && entry.path.startsWith(prefix));
	if (files.length === 0) throw new Error("empty source");
	const total = files.reduce((sum, entry) => sum + (entry.size ?? 0), 0);
	if (total > MAX_SOURCE_BYTES) throw new Error("source too large");
	const entries: ZipEntry[] = [];
	for (const file of files) {
		const res = await fetch(
			`https://raw.githubusercontent.com/aicentos/${source.repo}/${source.ref}/${file.path}`,
		);
		if (!res.ok) throw new Error(`HTTP ${res.status}`);
		entries.push({ name: file.path.slice(prefix.length), data: new Uint8Array(await res.arrayBuffer()) });
	}
	return { blob: buildZip(entries), filename: `${item.id}${item.version ? `-${item.version}` : ""}.zip` };
}

/** 触发浏览器保存 blob。 */
export function saveBlob(blob: Blob, filename: string): void {
	const url = URL.createObjectURL(blob);
	const anchor = document.createElement("a");
	anchor.href = url;
	anchor.download = filename;
	anchor.click();
	setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
