/**
 * Pure, dependency-free parsers for the data-viewer preview plugin.
 * Everything here is synchronous and side-effect free so it can be unit
 * tested without a DOM or host. All parsers cap how much they materialise
 * (rows / entries / cells) but still report the true totals.
 */

// ---------------------------------------------------------------------------
// Delimited text (CSV / TSV)
// ---------------------------------------------------------------------------

export interface DelimitedTable {
	/** Materialised rows (at most `maxRows`), each at most `maxColumns` cells. */
	rows: string[][];
	/** Total data rows in the file, including rows past the cap. */
	totalRows: number;
	/** Widest row seen (before the column cap). */
	columnCount: number;
	truncatedRows: boolean;
	truncatedColumns: boolean;
}

export interface DelimitedOptions {
	maxRows?: number;
	maxColumns?: number;
}

/**
 * RFC 4180-style delimited parser: quoted fields may contain the delimiter,
 * line breaks and `""` escapes. Handles CRLF / LF / CR, strips a BOM, and
 * does not invent a trailing row for a final newline.
 */
export function parseDelimited(
	text: string,
	delimiter: string,
	options: DelimitedOptions = {},
): DelimitedTable {
	const maxRows = options.maxRows ?? 500;
	const maxColumns = options.maxColumns ?? 50;
	const source = text.startsWith("\uFEFF") ? text.slice(1) : text;

	const rows: string[][] = [];
	let totalRows = 0;
	let columnCount = 0;
	let truncatedColumns = false;

	let row: string[] = [];
	let field = "";
	let inQuotes = false;
	// True once the current row has seen any content (char, quote or delimiter),
	// so a trailing newline does not produce a phantom empty row.
	let rowStarted = false;

	const endField = () => {
		if (row.length < maxColumns) row.push(field);
		else truncatedColumns = true;
		field = "";
	};
	const endRow = () => {
		endField();
		// row.length is capped; the true width may be larger, tracked via
		// fieldsInRow below.
		totalRows += 1;
		if (rows.length < maxRows) rows.push(row);
		row = [];
		rowStarted = false;
	};

	let fieldsInRow = 1;
	const noteFieldStart = () => {
		fieldsInRow += 1;
		if (fieldsInRow > columnCount) columnCount = fieldsInRow;
	};

	for (let i = 0; i < source.length; i += 1) {
		const ch = source[i];
		if (inQuotes) {
			if (ch === '"') {
				if (source[i + 1] === '"') {
					field += '"';
					i += 1;
				} else {
					inQuotes = false;
				}
			} else {
				field += ch;
			}
			continue;
		}
		if (ch === '"' && field === "") {
			inQuotes = true;
			rowStarted = true;
		} else if (ch === delimiter) {
			rowStarted = true;
			endField();
			noteFieldStart();
		} else if (ch === "\r" || ch === "\n") {
			if (ch === "\r" && source[i + 1] === "\n") i += 1;
			if (columnCount < fieldsInRow) columnCount = fieldsInRow;
			endRow();
			fieldsInRow = 1;
		} else {
			field += ch;
			rowStarted = true;
		}
	}
	if (rowStarted || field !== "" || row.length > 0) {
		if (columnCount < fieldsInRow) columnCount = fieldsInRow;
		endRow();
	}
	if (totalRows > 0 && columnCount === 0) columnCount = 1;

	return {
		rows,
		totalRows,
		columnCount,
		truncatedRows: totalRows > rows.length,
		truncatedColumns,
	};
}

/** Render selected rows as TSV text (for sending a table region to the agent). */
export function rowsToTsv(rows: string[][]): string {
	return rows
		.map((row) => row.map((cell) => cell.replace(/[\t\r\n]+/g, " ")).join("\t"))
		.join("\n");
}

export interface MergedTableSelection {
	/** Bounding box over every selected run (0-based, inclusive). */
	range: { startRow: number; startColumn: number; endRow: number; endColumn: number };
	/** Contiguous runs of selected data rows, ascending. */
	runs: [number, number][];
	rowCount: number;
	/**
	 * One payload carrying every run. The host keeps a single pending
	 * preview context per file, so sending one `table-region` per run made
	 * each call overwrite the previous segment; merging into a single call
	 * (with a unique selection id in the header line) is the plugin-side fix.
	 * Unselected rows inside the bounding box are NOT in `text`.
	 */
	text: string;
}

/**
 * Merge a possibly non-contiguous row selection into ONE agent payload.
 * `rows[0]` is the header; selected indices are data-row indices into
 * `rows` (1 = first data row). Returns null for an empty/invalid selection.
 */
export function buildMergedTableSelection(
	rows: string[][],
	selected: Iterable<number>,
	selectionId: string,
): MergedTableSelection | null {
	const header = rows[0];
	if (!header) return null;
	const sorted = [...new Set(selected)]
		.filter((row) => Number.isInteger(row) && row >= 1 && row < rows.length)
		.sort((a, b) => a - b);
	if (sorted.length === 0) return null;
	const runs: [number, number][] = [];
	for (const row of sorted) {
		const last = runs[runs.length - 1];
		if (last && row === last[1] + 1) last[1] = row;
		else runs.push([row, row]);
	}
	const runLabel = runs.map(([from, to]) => (from === to ? `${from}` : `${from}-${to}`)).join(",");
	const lines = [
		`<!-- centfox:table-selection id=${selectionId} rows=${runLabel} -->`,
		rowsToTsv([header]),
	];
	for (const [from, to] of runs) {
		lines.push(`# rows ${from === to ? from : `${from}-${to}`}`);
		lines.push(rowsToTsv(rows.slice(from, to + 1)));
	}
	return {
		range: {
			startRow: sorted[0],
			startColumn: 0,
			endRow: sorted[sorted.length - 1],
			endColumn: Math.max(0, header.length - 1),
		},
		runs,
		rowCount: sorted.length,
		text: lines.join("\n"),
	};
}

/** 1-based line/column range for a character-offset selection in `text`. */
export function computeTextRange(
	text: string,
	startOffset: number,
	endOffset: number,
): {
	startLine: number;
	startColumn: number;
	endLine: number;
	endColumn: number;
	startOffset: number;
	endOffset: number;
} {
	const clamp = (value: number) => Math.max(0, Math.min(text.length, Math.trunc(value)));
	let start = clamp(startOffset);
	let end = clamp(endOffset);
	if (end < start) [start, end] = [end, start];
	const locate = (offset: number) => {
		const before = text.slice(0, offset);
		const line = before.split("\n").length;
		const column = offset - before.lastIndexOf("\n");
		return { line, column };
	};
	const from = locate(start);
	const to = locate(end);
	return {
		startLine: from.line,
		startColumn: from.column,
		endLine: to.line,
		endColumn: to.column,
		startOffset: start,
		endOffset: end,
	};
}

// ---------------------------------------------------------------------------
// ZIP central directory (zip / jar / apk / epub)
// ---------------------------------------------------------------------------

export interface ZipEntry {
	name: string;
	isDirectory: boolean;
	/** Uncompressed size in bytes. */
	size: number;
	compressedSize: number;
	/** ISO timestamp from the DOS date/time fields, or null when unset. */
	modified: string | null;
	/** Compression method: 0 = stored, 8 = deflate; others are not extractable here. */
	method: number;
	/** General-purpose bit flags (bit 0 = encrypted, bit 11 = UTF-8 name). */
	flags: number;
	/** Byte offset of the local file header, for on-demand extraction. */
	localHeaderOffset: number;
}

export interface ZipDirectory {
	entries: ZipEntry[];
	totalEntries: number;
	truncated: boolean;
	comment: string;
}

const EOCD_SIGNATURE = 0x06054b50;
const ZIP64_EOCD_SIGNATURE = 0x06064b50;
const ZIP64_LOCATOR_SIGNATURE = 0x07064b50;
const CENTRAL_SIGNATURE = 0x02014b50;

function dosDateTime(date: number, time: number): string | null {
	if (date === 0) return null;
	const day = date & 0x1f;
	const month = ((date >> 5) & 0x0f) - 1;
	const year = ((date >> 9) & 0x7f) + 1980;
	const seconds = (time & 0x1f) * 2;
	const minutes = (time >> 5) & 0x3f;
	const hours = (time >> 11) & 0x1f;
	if (month < 0 || month > 11 || day < 1 || day > 31) return null;
	const stamp = new Date(Date.UTC(year, month, day, hours, minutes, seconds));
	return Number.isNaN(stamp.getTime()) ? null : stamp.toISOString();
}

/**
 * List a ZIP archive's contents by parsing only its central directory —
 * nothing is decompressed. Throws on input that is not a ZIP archive.
 */
export function parseZipDirectory(
	input: ArrayBuffer | Uint8Array,
	options: { maxEntries?: number } = {},
): ZipDirectory {
	const maxEntries = options.maxEntries ?? 1000;
	const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const length = bytes.byteLength;
	if (length < 22) throw new Error("not a zip archive: file too small");

	// Find the End Of Central Directory record, scanning backwards over the
	// maximum comment size. A candidate only counts when its comment length
	// lands exactly on EOF, which rejects signature bytes inside file data.
	let eocd = -1;
	const scanFloor = Math.max(0, length - 22 - 0xffff);
	for (let i = length - 22; i >= scanFloor; i -= 1) {
		if (view.getUint32(i, true) === EOCD_SIGNATURE && i + 22 + view.getUint16(i + 20, true) === length) {
			eocd = i;
			break;
		}
	}
	if (eocd < 0) throw new Error("not a zip archive: end of central directory not found");

	let totalEntries: number = view.getUint16(eocd + 10, true);
	let directoryOffset: number = view.getUint32(eocd + 16, true);
	const commentLength = view.getUint16(eocd + 20, true);
	const comment = new TextDecoder().decode(bytes.subarray(eocd + 22, eocd + 22 + commentLength));

	// ZIP64: sentinel values mean the real numbers live in the ZIP64 EOCD,
	// located via the locator record immediately before the plain EOCD.
	if (totalEntries === 0xffff || directoryOffset === 0xffffffff) {
		const locator = eocd - 20;
		if (locator < 0 || view.getUint32(locator, true) !== ZIP64_LOCATOR_SIGNATURE) {
			throw new Error("invalid zip64 archive: locator not found");
		}
		const zip64Offset = Number(view.getBigUint64(locator + 8, true));
		if (zip64Offset + 56 > length || view.getUint32(zip64Offset, true) !== ZIP64_EOCD_SIGNATURE) {
			throw new Error("invalid zip64 archive: record not found");
		}
		totalEntries = Number(view.getBigUint64(zip64Offset + 32, true));
		directoryOffset = Number(view.getBigUint64(zip64Offset + 48, true));
	}

	const entries: ZipEntry[] = [];
	const utf8 = new TextDecoder("utf-8");
	const latin1 = new TextDecoder("iso-8859-1");
	let offset = directoryOffset;
	for (let index = 0; index < totalEntries; index += 1) {
		if (offset + 46 > length || view.getUint32(offset, true) !== CENTRAL_SIGNATURE) {
			throw new Error("invalid zip archive: central directory is truncated");
		}
		const flags = view.getUint16(offset + 8, true);
		const method = view.getUint16(offset + 10, true);
		let localHeaderOffset: number = view.getUint32(offset + 42, true);
		const modified = dosDateTime(view.getUint16(offset + 14, true), view.getUint16(offset + 12, true));
		let compressedSize: number = view.getUint32(offset + 20, true);
		let size: number = view.getUint32(offset + 24, true);
		const nameLength = view.getUint16(offset + 28, true);
		const extraLength = view.getUint16(offset + 30, true);
		const entryCommentLength = view.getUint16(offset + 32, true);
		const nameStart = offset + 46;
		const extraStart = nameStart + nameLength;
		const next = extraStart + extraLength + entryCommentLength;
		if (next > length) throw new Error("invalid zip archive: central directory is truncated");

		// ZIP64 extra field (0x0001) carries 8-byte sizes for sentinel fields,
		// in the order: uncompressed, compressed, local offset, disk.
		if (
			size === 0xffffffff ||
			compressedSize === 0xffffffff ||
			localHeaderOffset === 0xffffffff
		) {
			let extra = extraStart;
			const extraEnd = extraStart + extraLength;
			while (extra + 4 <= extraEnd) {
				const tag = view.getUint16(extra, true);
				const fieldSize = view.getUint16(extra + 2, true);
				if (tag === 0x0001) {
					let cursor = extra + 4;
					if (size === 0xffffffff) {
						size = Number(view.getBigUint64(cursor, true));
						cursor += 8;
					}
					if (compressedSize === 0xffffffff) {
						compressedSize = Number(view.getBigUint64(cursor, true));
						cursor += 8;
					}
					if (localHeaderOffset === 0xffffffff) {
						localHeaderOffset = Number(view.getBigUint64(cursor, true));
					}
					break;
				}
				extra += 4 + fieldSize;
			}
		}

		if (entries.length < maxEntries) {
			const nameBytes = bytes.subarray(nameStart, nameStart + nameLength);
			// Flag bit 11 marks UTF-8 names; otherwise names are legacy-encoded.
			const name = (flags & 0x800 ? utf8 : latin1).decode(nameBytes);
			entries.push({
				name,
				isDirectory: name.endsWith("/"),
				size,
				compressedSize,
				modified,
				method,
				flags,
				localHeaderOffset,
			});
		}
		offset = next;
	}

	return {
		entries,
		totalEntries,
		truncated: totalEntries > entries.length,
		comment,
	};
}

const LOCAL_SIGNATURE = 0x04034b50;

/**
 * Extract one entry on demand (stored or deflate via the platform
 * `DecompressionStream` — no zip library). Refuses encrypted entries,
 * unknown methods and entries whose declared uncompressed size exceeds
 * `maxBytes` (zip-bomb guard; the inflated stream is also capped).
 */
export async function extractZipEntry(
	input: ArrayBuffer | Uint8Array,
	entry: ZipEntry,
	options: { maxBytes?: number } = {},
): Promise<Uint8Array> {
	const maxBytes = options.maxBytes ?? 16 * 1024 * 1024;
	if (entry.isDirectory) return new Uint8Array(0);
	if (entry.flags & 0x1) throw new Error(`zip entry is encrypted: ${entry.name}`);
	if (entry.size > maxBytes) {
		throw new Error(`zip entry too large to extract: ${entry.name} (${entry.size} bytes)`);
	}
	const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const offset = entry.localHeaderOffset;
	if (offset + 30 > bytes.byteLength || view.getUint32(offset, true) !== LOCAL_SIGNATURE) {
		throw new Error(`invalid zip archive: local header missing for ${entry.name}`);
	}
	const nameLength = view.getUint16(offset + 26, true);
	const extraLength = view.getUint16(offset + 28, true);
	const dataStart = offset + 30 + nameLength + extraLength;
	const dataEnd = dataStart + entry.compressedSize;
	if (dataEnd > bytes.byteLength) {
		throw new Error(`invalid zip archive: entry data truncated for ${entry.name}`);
	}
	const compressed = bytes.subarray(dataStart, dataEnd);
	if (entry.method === 0) return compressed.slice();
	if (entry.method !== 8) {
		throw new Error(`unsupported zip compression method ${entry.method}: ${entry.name}`);
	}
	if (typeof DecompressionStream === "undefined") {
		throw new Error("deflate decompression is not available in this runtime");
	}
	const stream = new Blob([compressed.slice().buffer as ArrayBuffer])
		.stream()
		.pipeThrough(new DecompressionStream("deflate-raw"));
	const reader = stream.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		total += value.byteLength;
		if (total > maxBytes) {
			await reader.cancel();
			throw new Error(`zip entry too large to extract: ${entry.name}`);
		}
		chunks.push(value);
	}
	const out = new Uint8Array(total);
	let cursor = 0;
	for (const chunk of chunks) {
		out.set(chunk, cursor);
		cursor += chunk.byteLength;
	}
	return out;
}

export async function extractZipText(
	input: ArrayBuffer | Uint8Array,
	entry: ZipEntry,
	options: { maxBytes?: number } = {},
): Promise<string> {
	return new TextDecoder("utf-8").decode(await extractZipEntry(input, entry, options));
}

// ---------------------------------------------------------------------------
// Archive directory tree
// ---------------------------------------------------------------------------

export interface ArchiveTreeNode {
	/** Last path segment ("" for the root). */
	name: string;
	/** Full archive path; directories end with "/". */
	path: string;
	isDirectory: boolean;
	size: number;
	compressedSize: number;
	modified: string | null;
	/** Files anywhere below this node (1 for a file). */
	fileCount: number;
	/** Sum of uncompressed sizes below this node. */
	totalSize: number;
	children: ArchiveTreeNode[];
}

/** Fold a flat central-directory listing into a sorted directory tree. */
export function buildArchiveTree(entries: ZipEntry[]): ArchiveTreeNode {
	const root: ArchiveTreeNode = {
		name: "",
		path: "",
		isDirectory: true,
		size: 0,
		compressedSize: 0,
		modified: null,
		fileCount: 0,
		totalSize: 0,
		children: [],
	};
	const directories = new Map<string, ArchiveTreeNode>([["", root]]);
	const ensureDirectory = (path: string): ArchiveTreeNode => {
		const existing = directories.get(path);
		if (existing) return existing;
		const parentPath = path.slice(0, path.lastIndexOf("/", path.length - 2) + 1);
		const parent = ensureDirectory(parentPath);
		const node: ArchiveTreeNode = {
			name: path.slice(parentPath.length, -1),
			path,
			isDirectory: true,
			size: 0,
			compressedSize: 0,
			modified: null,
			fileCount: 0,
			totalSize: 0,
			children: [],
		};
		parent.children.push(node);
		directories.set(path, node);
		return node;
	};
	for (const entry of entries) {
		const clean = entry.name.replace(/^\/+/, "");
		if (clean === "") continue;
		if (entry.isDirectory) {
			const node = ensureDirectory(clean.endsWith("/") ? clean : `${clean}/`);
			node.modified = entry.modified;
			continue;
		}
		const slash = clean.lastIndexOf("/");
		const parent = ensureDirectory(slash >= 0 ? clean.slice(0, slash + 1) : "");
		parent.children.push({
			name: clean.slice(slash + 1),
			path: clean,
			isDirectory: false,
			size: entry.size,
			compressedSize: entry.compressedSize,
			modified: entry.modified,
			fileCount: 1,
			totalSize: entry.size,
			children: [],
		});
	}
	const finish = (node: ArchiveTreeNode): void => {
		node.children.sort((a, b) =>
			a.isDirectory === b.isDirectory
				? a.name.localeCompare(b.name)
				: a.isDirectory
					? -1
					: 1,
		);
		for (const child of node.children) {
			finish(child);
			if (node !== child) {
				node.fileCount += child.isDirectory ? child.fileCount : 1;
				node.totalSize += child.totalSize;
			}
		}
	};
	finish(root);
	return root;
}

/**
 * Keep only branches whose path matches `query` (case-insensitive substring),
 * preserving ancestors of matches. Empty query returns the tree unchanged.
 */
export function pruneArchiveTree(
	node: ArchiveTreeNode,
	query: string,
): ArchiveTreeNode | null {
	const needle = query.trim().toLowerCase();
	if (needle === "") return node;
	const children = node.children
		.map((child) => pruneArchiveTree(child, needle))
		.filter((child): child is ArchiveTreeNode => child !== null);
	if (children.length === 0 && !node.path.toLowerCase().includes(needle)) return null;
	return { ...node, children };
}

// ---------------------------------------------------------------------------
// EPUB (zip + container.xml + OPF manifest/spine)
// ---------------------------------------------------------------------------

export interface EpubChapter {
	id: string;
	href: string;
	title: string;
	text: string;
}

export interface EpubBook {
	title: string | null;
	creator: string | null;
	language: string | null;
	chapters: EpubChapter[];
	totalChapters: number;
	truncated: boolean;
}

function xmlAttributes(tag: string): Map<string, string> {
	const attrs = new Map<string, string>();
	for (const match of tag.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
		attrs.set(match[1].toLowerCase(), decodeXmlEntities(match[2] ?? match[3] ?? ""));
	}
	return attrs;
}

export function decodeXmlEntities(text: string): string {
	return text
		.replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) =>
			String.fromCodePoint(Number.parseInt(hex, 16)),
		)
		.replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
		.replace(/&quot;/g, '"')
		.replace(/&apos;/g, "'")
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&nbsp;/g, " ")
		.replace(/&amp;/g, "&");
}

/** XHTML chapter markup -> readable plain text (scripts/styles dropped). */
export function xhtmlToText(markup: string): string {
	const withoutBlocks = markup
		.replace(/<(script|style|head)[\s\S]*?<\/\1\s*>/gi, " ")
		.replace(/<!--[\s\S]*?-->/g, " ")
		.replace(/<br\s*\/?>/gi, "\n")
		.replace(/<\/(p|div|section|article|li|tr|h[1-6]|blockquote|pre)\s*>/gi, "\n\n")
		.replace(/<[^>]+>/g, " ");
	return decodeXmlEntities(withoutBlocks)
		.split("\n")
		.map((line) => line.replace(/[ \t\f\v]+/g, " ").trim())
		.join("\n")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
}

function resolveArchivePath(baseDir: string, href: string): string {
	const clean = decodeURIComponent(href.split("#")[0] ?? "");
	const parts = (baseDir + clean).split("/");
	const out: string[] = [];
	for (const part of parts) {
		if (part === "" || part === ".") continue;
		if (part === "..") out.pop();
		else out.push(part);
	}
	return out.join("/");
}

function firstTagText(xml: string, localName: string): string | null {
	const match = new RegExp(
		`<(?:[\\w.-]+:)?${localName}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w.-]+:)?${localName}\\s*>`,
		"i",
	).exec(xml);
	if (!match) return null;
	const text = xhtmlToText(match[1]);
	return text === "" ? null : text;
}

/**
 * Read an EPUB: container.xml -> OPF -> manifest + spine, then extract each
 * spine chapter's text in reading order. Chapters past the caps are counted
 * in `totalChapters` but not materialised.
 */
export async function parseEpub(
	input: ArrayBuffer | Uint8Array,
	options: { maxChapters?: number; maxChapterChars?: number } = {},
): Promise<EpubBook> {
	const maxChapters = options.maxChapters ?? 100;
	const maxChapterChars = options.maxChapterChars ?? 50_000;
	const directory = parseZipDirectory(input, { maxEntries: 10_000 });
	const byName = new Map(directory.entries.map((entry) => [entry.name, entry]));
	const containerEntry = byName.get("META-INF/container.xml");
	if (!containerEntry) throw new Error("not an epub: META-INF/container.xml missing");
	const containerXml = await extractZipText(input, containerEntry, { maxBytes: 1024 * 1024 });
	const rootfile = /<rootfile\b[^>]*>/i.exec(containerXml)?.[0];
	const opfPath = rootfile ? xmlAttributes(rootfile).get("full-path") : undefined;
	if (!opfPath) throw new Error("not an epub: container.xml has no rootfile");
	const opfEntry = byName.get(opfPath);
	if (!opfEntry) throw new Error(`not an epub: OPF missing at ${opfPath}`);
	const opf = await extractZipText(input, opfEntry, { maxBytes: 4 * 1024 * 1024 });
	const opfDir = opfPath.includes("/") ? opfPath.slice(0, opfPath.lastIndexOf("/") + 1) : "";

	const manifest = new Map<string, { href: string; mediaType: string }>();
	for (const match of opf.matchAll(/<item\b[^>]*>/gi)) {
		const attrs = xmlAttributes(match[0]);
		const id = attrs.get("id");
		const href = attrs.get("href");
		if (id && href) {
			manifest.set(id, { href, mediaType: attrs.get("media-type") ?? "" });
		}
	}
	const spineIds = [...opf.matchAll(/<itemref\b[^>]*>/gi)]
		.map((match) => xmlAttributes(match[0]).get("idref"))
		.filter((id): id is string => typeof id === "string" && manifest.has(id));

	const chapters: EpubChapter[] = [];
	for (const id of spineIds.slice(0, maxChapters)) {
		const item = manifest.get(id);
		if (!item) continue;
		const path = resolveArchivePath(opfDir, item.href);
		const entry = byName.get(path);
		if (!entry) continue;
		const markup = await extractZipText(input, entry, { maxBytes: 8 * 1024 * 1024 });
		const text = xhtmlToText(markup);
		const heading =
			firstTagText(markup, "title") ??
			/<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]\s*>/i.exec(markup)?.[1];
		chapters.push({
			id,
			href: path,
			title: heading ? xhtmlToText(heading) || path : path,
			text: text.length > maxChapterChars ? `${text.slice(0, maxChapterChars)}\n…` : text,
		});
	}
	return {
		title: firstTagText(opf, "title"),
		creator: firstTagText(opf, "creator"),
		language: firstTagText(opf, "language"),
		chapters,
		totalChapters: spineIds.length,
		truncated: spineIds.length > chapters.length,
	};
}

// ---------------------------------------------------------------------------
// HTML sandbox document
// ---------------------------------------------------------------------------

/**
 * Wrap untrusted HTML for an `<iframe sandbox="">`: a CSP meta additionally
 * blocks every external subresource (tracking pixels, remote CSS/fonts)
 * while keeping inline styles and data:/blob: images working.
 */
export function buildSandboxedHtmlDocument(html: string): string {
	const csp =
		'<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data: blob:; media-src data: blob:; style-src \'unsafe-inline\'; font-src data:">';
	const headOpen = /<head\b[^>]*>/i.exec(html);
	if (headOpen) {
		const at = headOpen.index + headOpen[0].length;
		return `${html.slice(0, at)}${csp}${html.slice(at)}`;
	}
	return `${csp}${html}`;
}

// ---------------------------------------------------------------------------
// Jupyter notebook (.ipynb)
// ---------------------------------------------------------------------------

export interface NotebookOutput {
	kind: "stream" | "result" | "error" | "image" | "html" | "markdown";
	text: string;
	/** stdout / stderr for stream outputs. */
	streamName?: string;
	/** data: URL for image outputs (png/jpeg), ready for an <img>. */
	imageDataUrl?: string;
}

export interface NotebookCell {
	type: "markdown" | "code" | "raw";
	source: string;
	executionCount: number | null;
	outputs: NotebookOutput[];
}

export interface Notebook {
	cells: NotebookCell[];
	totalCells: number;
	truncated: boolean;
	language: string | null;
}

function asText(value: unknown): string {
	if (typeof value === "string") return value;
	if (Array.isArray(value)) return value.filter((part) => typeof part === "string").join("");
	return "";
}

function truncateText(text: string, maxChars: number): string {
	return text.length > maxChars ? `${text.slice(0, maxChars)}\n…` : text;
}

/** Parse a .ipynb JSON document into displayable cells. Throws on bad JSON. */
export function parseNotebook(
	text: string,
	options: { maxCells?: number; maxOutputChars?: number } = {},
): Notebook {
	const maxCells = options.maxCells ?? 200;
	const maxOutputChars = options.maxOutputChars ?? 4000;
	const parsed: unknown = JSON.parse(text);
	if (typeof parsed !== "object" || parsed === null) {
		throw new Error("not a notebook: root is not an object");
	}
	const root = parsed as Record<string, unknown>;
	const rawCells = Array.isArray(root.cells) ? root.cells : [];
	const metadata =
		typeof root.metadata === "object" && root.metadata !== null
			? (root.metadata as Record<string, unknown>)
			: {};
	const languageInfo =
		typeof metadata.language_info === "object" && metadata.language_info !== null
			? (metadata.language_info as Record<string, unknown>)
			: {};
	const kernelSpec =
		typeof metadata.kernelspec === "object" && metadata.kernelspec !== null
			? (metadata.kernelspec as Record<string, unknown>)
			: {};
	const language =
		typeof languageInfo.name === "string"
			? languageInfo.name
			: typeof kernelSpec.language === "string"
				? kernelSpec.language
				: null;

	const cells: NotebookCell[] = [];
	for (const raw of rawCells.slice(0, maxCells)) {
		if (typeof raw !== "object" || raw === null) continue;
		const cell = raw as Record<string, unknown>;
		const type =
			cell.cell_type === "markdown" ? "markdown" : cell.cell_type === "raw" ? "raw" : "code";
		const outputs: NotebookOutput[] = [];
		if (type === "code" && Array.isArray(cell.outputs)) {
			for (const rawOutput of cell.outputs) {
				if (typeof rawOutput !== "object" || rawOutput === null) continue;
				const output = rawOutput as Record<string, unknown>;
				if (output.output_type === "stream") {
					outputs.push({
						kind: "stream",
						text: truncateText(asText(output.text), maxOutputChars),
						streamName: typeof output.name === "string" ? output.name : undefined,
					});
				} else if (output.output_type === "error") {
					const headline = [output.ename, output.evalue]
						.filter((part) => typeof part === "string" && part !== "")
						.join(": ");
					// Tracebacks carry ANSI colour escapes; strip them for display.
					const traceback = asText(output.traceback).replace(/\u001b\[[0-9;]*m/g, "");
					outputs.push({
						kind: "error",
						text: truncateText(traceback || headline, maxOutputChars),
					});
				} else if (
					output.output_type === "execute_result" ||
					output.output_type === "display_data"
				) {
					const data =
						typeof output.data === "object" && output.data !== null
							? (output.data as Record<string, unknown>)
							: {};
					const png = asText(data["image/png"]).replace(/\s+/g, "");
					const jpeg = asText(data["image/jpeg"]).replace(/\s+/g, "");
					if (png !== "" || jpeg !== "") {
						outputs.push({
							kind: "image",
							text: asText(data["text/plain"]),
							imageDataUrl: png
								? `data:image/png;base64,${png}`
								: `data:image/jpeg;base64,${jpeg}`,
						});
					} else if (asText(data["text/markdown"]) !== "") {
						outputs.push({
							kind: "markdown",
							text: truncateText(asText(data["text/markdown"]), maxOutputChars),
						});
					} else if (asText(data["text/html"]) !== "") {
						// Rich HTML (e.g. pandas tables) beats its text/plain twin;
						// the view renders it in the same sandbox as .html files.
						outputs.push({
							kind: "html",
							text: truncateText(asText(data["text/html"]), maxOutputChars),
						});
					} else if (asText(data["text/plain"]) !== "") {
						outputs.push({
							kind: "result",
							text: truncateText(asText(data["text/plain"]), maxOutputChars),
						});
					}
				}
			}
		}
		cells.push({
			type,
			source: asText(cell.source),
			executionCount: typeof cell.execution_count === "number" ? cell.execution_count : null,
			outputs,
		});
	}

	return {
		cells,
		totalCells: rawCells.length,
		truncated: rawCells.length > cells.length,
		language,
	};
}

// ---------------------------------------------------------------------------
// Mermaid (textual degradation — no mermaid library)
// ---------------------------------------------------------------------------

export interface MermaidNode {
	id: string;
	label: string;
}

export interface MermaidEdge {
	from: string;
	to: string;
	label: string | null;
}

export interface MermaidDiagram {
	/** First keyword of the diagram, e.g. "flowchart", "sequenceDiagram". */
	diagramType: string | null;
	nodes: MermaidNode[];
	edges: MermaidEdge[];
}

const NODE_ID = String.raw`[A-Za-z0-9_]+(?:-[A-Za-z0-9_]+)*`;
const NODE_SHAPE = String.raw`(?:\[\[[^\]]*\]\]|\[[^\]]*\]|\(\([^)]*\)\)|\([^)]*\)|\{[^}]*\}|>[^\]]*\])?`;
// The target id is a lookahead so chained edges (A --> B --> C) match twice.
const EDGE_PATTERN = new RegExp(
	String.raw`(${NODE_ID})${NODE_SHAPE}\s*(?:--\s+([^->|][^|]*?)\s+-->|(-->|---|-\.->|==>|--x|--o|->>|-->>|->|-x|-o))\s*(?:\|([^|]*)\|\s*)?(?=(${NODE_ID}))`,
	"g",
);
const NODE_DEF_PATTERN =
	new RegExp(
	String.raw`(${NODE_ID})\s*(?:\[\[([^\]]*)\]\]|\[([^\]]*)\]|\(\(([^)]*)\)\)|\(([^)]*)\)|\{([^}]*)\}|>([^\]]*)\])`,
	"g",
);
const PARTICIPANT_PATTERN = new RegExp(String.raw`^\s*(?:participant|actor)\s+(${NODE_ID})(?:\s+as\s+(.+))?$`);
const SEQUENCE_MESSAGE_PATTERN =
	new RegExp(
	String.raw`^\s*(${NODE_ID})\s*(?:->>|-->>|->|-->|-x|--x|-o|--o)\s*(${NODE_ID})\s*:\s*(.*)$`,
);

function cleanLabel(raw: string): string {
	return raw.trim().replace(/^["']|["']$/g, "").trim();
}

/**
 * Extract diagram type, nodes and edges from Mermaid source without rendering
 * it. This is a best-effort textual summary: flowchart/graph edges, node
 * shape labels and sequence-diagram participants/messages are recognised;
 * anything else still shows up via the source view.
 */
export function parseMermaid(text: string): MermaidDiagram {
	const nodes = new Map<string, string>();
	const edges: MermaidEdge[] = [];
	let diagramType: string | null = null;

	const ensureNode = (id: string, label?: string) => {
		if (!nodes.has(id)) nodes.set(id, label && label !== "" ? label : id);
		else if (label && label !== "" && nodes.get(id) === id) nodes.set(id, label);
	};

	for (const rawLine of text.split(/\r?\n/)) {
		const line = rawLine.replace(/%%.*$/, "").trim();
		if (line === "") continue;
		if (diagramType === null) {
			diagramType = line.split(/\s+/)[0] ?? null;
			continue;
		}

		const participant = PARTICIPANT_PATTERN.exec(line);
		if (participant) {
			ensureNode(participant[1], participant[2] ? cleanLabel(participant[2]) : undefined);
			continue;
		}

		const message = SEQUENCE_MESSAGE_PATTERN.exec(line);
		if (message && diagramType === "sequenceDiagram") {
			ensureNode(message[1]);
			ensureNode(message[2]);
			edges.push({
				from: message[1],
				to: message[2],
				label: message[3] ? cleanLabel(message[3]) : null,
			});
			continue;
		}

		for (const match of line.matchAll(NODE_DEF_PATTERN)) {
			const label = match.slice(2).find((group) => group !== undefined);
			ensureNode(match[1], label ? cleanLabel(label) : undefined);
		}
		for (const match of line.matchAll(EDGE_PATTERN)) {
			const [, from, inlineLabel, , pipeLabel, to] = match;
			ensureNode(from);
			ensureNode(to);
			const label = pipeLabel ?? inlineLabel;
			edges.push({ from, to, label: label ? cleanLabel(label) : null });
		}
	}

	return {
		diagramType,
		nodes: [...nodes.entries()].map(([id, label]) => ({ id, label })),
		edges,
	};
}

// ---------------------------------------------------------------------------
// Shared formatting
// ---------------------------------------------------------------------------

export function formatBytes(bytes: number): string {
	if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
	return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}
