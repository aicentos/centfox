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
		if (size === 0xffffffff || compressedSize === 0xffffffff) {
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

// ---------------------------------------------------------------------------
// Jupyter notebook (.ipynb)
// ---------------------------------------------------------------------------

export interface NotebookOutput {
	kind: "stream" | "result" | "error" | "image" | "html";
	text: string;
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
					if (typeof data["image/png"] === "string" || typeof data["image/jpeg"] === "string") {
						outputs.push({ kind: "image", text: asText(data["text/plain"]) });
					} else if (asText(data["text/plain"]) !== "") {
						outputs.push({
							kind: "result",
							text: truncateText(asText(data["text/plain"]), maxOutputChars),
						});
					} else if (asText(data["text/html"]) !== "") {
						outputs.push({
							kind: "html",
							text: truncateText(asText(data["text/html"]), maxOutputChars),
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
