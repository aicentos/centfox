import { describe, expect, it } from "vitest";
import {
	formatBytes,
	parseDelimited,
	parseMermaid,
	parseNotebook,
	parseZipDirectory,
	rowsToTsv,
} from "./parsers";

describe("parseDelimited", () => {
	it("parses plain CSV rows with a header", () => {
		const table = parseDelimited("name,age\nAda,36\nBo,4\n", ",");
		expect(table.rows).toEqual([
			["name", "age"],
			["Ada", "36"],
			["Bo", "4"],
		]);
		expect(table.totalRows).toBe(3);
		expect(table.columnCount).toBe(2);
		expect(table.truncatedRows).toBe(false);
	});

	it("handles quoted delimiters, escaped quotes and embedded newlines", () => {
		const table = parseDelimited('a,b\n"x,y","say ""hi"""\n"multi\nline",z', ",");
		expect(table.rows).toEqual([
			["a", "b"],
			["x,y", 'say "hi"'],
			["multi\nline", "z"],
		]);
	});

	it("handles CRLF, a BOM and TSV", () => {
		const table = parseDelimited("\uFEFFa\tb\r\n1\t2\r\n", "\t");
		expect(table.rows).toEqual([
			["a", "b"],
			["1", "2"],
		]);
	});

	it("caps materialised rows and columns but reports true totals", () => {
		const text = ["a,b,c", "1,2,3", "4,5,6", "7,8,9"].join("\n");
		const table = parseDelimited(text, ",", { maxRows: 2, maxColumns: 2 });
		expect(table.rows).toEqual([
			["a", "b"],
			["1", "2"],
		]);
		expect(table.totalRows).toBe(4);
		expect(table.columnCount).toBe(3);
		expect(table.truncatedRows).toBe(true);
		expect(table.truncatedColumns).toBe(true);
	});

	it("returns an empty table for empty input", () => {
		const table = parseDelimited("", ",");
		expect(table.rows).toEqual([]);
		expect(table.totalRows).toBe(0);
	});

	it("renders rows as TSV, flattening tabs and newlines inside cells", () => {
		expect(rowsToTsv([["a\tb", "c\nd"], ["e", "f"]])).toBe("a b\tc d\ne\tf");
	});
});

/** Build a minimal stored (uncompressed) ZIP archive in memory. */
function buildZip(files: { name: string; content: string }[], comment = ""): Uint8Array {
	const encoder = new TextEncoder();
	const chunks: Uint8Array[] = [];
	const central: Uint8Array[] = [];
	let offset = 0;
	const push = (chunk: Uint8Array) => {
		chunks.push(chunk);
		offset += chunk.length;
	};

	for (const file of files) {
		const name = encoder.encode(file.name);
		const data = encoder.encode(file.content);
		const localOffset = offset;
		const local = new DataView(new ArrayBuffer(30));
		local.setUint32(0, 0x04034b50, true);
		local.setUint16(4, 20, true);
		local.setUint16(8, 0, true); // stored
		local.setUint32(18, data.length, true);
		local.setUint32(22, data.length, true);
		local.setUint16(26, name.length, true);
		push(new Uint8Array(local.buffer));
		push(name);
		push(data);

		const entry = new DataView(new ArrayBuffer(46));
		entry.setUint32(0, 0x02014b50, true);
		entry.setUint16(4, 20, true);
		entry.setUint16(6, 20, true);
		entry.setUint16(8, 0x800, true); // UTF-8 name flag
		entry.setUint16(12, 0, true); // DOS time
		entry.setUint16(14, 0x21, true); // DOS date: 1980-01-01
		entry.setUint32(20, data.length, true);
		entry.setUint32(24, data.length, true);
		entry.setUint16(28, name.length, true);
		entry.setUint32(42, localOffset, true);
		central.push(new Uint8Array(entry.buffer), name);
	}

	const directoryOffset = offset;
	for (const chunk of central) push(chunk);
	const directorySize = offset - directoryOffset;
	const commentBytes = encoder.encode(comment);
	const eocd = new DataView(new ArrayBuffer(22));
	eocd.setUint32(0, 0x06054b50, true);
	eocd.setUint16(8, files.length, true);
	eocd.setUint16(10, files.length, true);
	eocd.setUint32(12, directorySize, true);
	eocd.setUint32(16, directoryOffset, true);
	eocd.setUint16(20, commentBytes.length, true);
	push(new Uint8Array(eocd.buffer));
	push(commentBytes);

	const out = new Uint8Array(offset);
	let cursor = 0;
	for (const chunk of chunks) {
		out.set(chunk, cursor);
		cursor += chunk.length;
	}
	return out;
}

describe("parseZipDirectory", () => {
	it("lists entries from the central directory without decompressing", () => {
		const zip = buildZip(
			[
				{ name: "docs/", content: "" },
				{ name: "docs/readme.txt", content: "hello" },
				{ name: "图片.png", content: "1234567" },
			],
			"archive comment",
		);
		const directory = parseZipDirectory(zip);
		expect(directory.totalEntries).toBe(3);
		expect(directory.truncated).toBe(false);
		expect(directory.comment).toBe("archive comment");
		expect(directory.entries).toEqual([
			{
				name: "docs/",
				isDirectory: true,
				size: 0,
				compressedSize: 0,
				modified: "1980-01-01T00:00:00.000Z",
			},
			{
				name: "docs/readme.txt",
				isDirectory: false,
				size: 5,
				compressedSize: 5,
				modified: "1980-01-01T00:00:00.000Z",
			},
			{
				name: "图片.png",
				isDirectory: false,
				size: 7,
				compressedSize: 7,
				modified: "1980-01-01T00:00:00.000Z",
			},
		]);
	});

	it("caps materialised entries but reports the total", () => {
		const zip = buildZip([
			{ name: "a.txt", content: "a" },
			{ name: "b.txt", content: "b" },
			{ name: "c.txt", content: "c" },
		]);
		const directory = parseZipDirectory(zip, { maxEntries: 2 });
		expect(directory.entries.map((entry) => entry.name)).toEqual(["a.txt", "b.txt"]);
		expect(directory.totalEntries).toBe(3);
		expect(directory.truncated).toBe(true);
	});

	it("rejects non-zip input", () => {
		expect(() => parseZipDirectory(new TextEncoder().encode("not a zip at all, really"))).toThrow(
			/not a zip/,
		);
		expect(() => parseZipDirectory(new Uint8Array(4))).toThrow(/too small/);
	});
});

describe("parseNotebook", () => {
	it("parses markdown, code and outputs", () => {
		const notebook = parseNotebook(
			JSON.stringify({
				metadata: { language_info: { name: "python" } },
				cells: [
					{ cell_type: "markdown", source: ["# Title\n", "body"] },
					{
						cell_type: "code",
						execution_count: 3,
						source: "print(1)",
						outputs: [
							{ output_type: "stream", name: "stdout", text: ["1\n"] },
							{
								output_type: "execute_result",
								data: { "text/plain": "2" },
							},
						],
					},
					{
						cell_type: "code",
						execution_count: null,
						source: ["raise ValueError()"],
						outputs: [
							{
								output_type: "error",
								ename: "ValueError",
								evalue: "bad",
								traceback: ["\u001b[31mValueError\u001b[0m: bad"],
							},
						],
					},
				],
			}),
		);
		expect(notebook.language).toBe("python");
		expect(notebook.totalCells).toBe(3);
		expect(notebook.cells[0]).toEqual({
			type: "markdown",
			source: "# Title\nbody",
			executionCount: null,
			outputs: [],
		});
		expect(notebook.cells[1].executionCount).toBe(3);
		expect(notebook.cells[1].outputs).toEqual([
			{ kind: "stream", text: "1\n" },
			{ kind: "result", text: "2" },
		]);
		expect(notebook.cells[2].outputs).toEqual([{ kind: "error", text: "ValueError: bad" }]);
	});

	it("caps cells and truncates long output", () => {
		const notebook = parseNotebook(
			JSON.stringify({
				cells: [
					{
						cell_type: "code",
						source: "x",
						outputs: [{ output_type: "stream", text: "y".repeat(100) }],
					},
					{ cell_type: "markdown", source: "more" },
				],
			}),
			{ maxCells: 1, maxOutputChars: 10 },
		);
		expect(notebook.cells).toHaveLength(1);
		expect(notebook.totalCells).toBe(2);
		expect(notebook.truncated).toBe(true);
		expect(notebook.cells[0].outputs[0].text).toBe(`${"y".repeat(10)}\n…`);
	});

	it("rejects invalid JSON", () => {
		expect(() => parseNotebook("{nope")).toThrow();
	});
});

describe("parseMermaid", () => {
	it("extracts flowchart nodes, labels and edges", () => {
		const diagram = parseMermaid(
			[
				"flowchart TD",
				"  A[Start] --> B{Decision}",
				"  B -->|yes| C(Done)",
				"  B -- no --> D[Retry]",
				"  D --> B",
			].join("\n"),
		);
		expect(diagram.diagramType).toBe("flowchart");
		expect(diagram.nodes).toEqual([
			{ id: "A", label: "Start" },
			{ id: "B", label: "Decision" },
			{ id: "C", label: "Done" },
			{ id: "D", label: "Retry" },
		]);
		expect(diagram.edges).toEqual([
			{ from: "A", to: "B", label: null },
			{ from: "B", to: "C", label: "yes" },
			{ from: "B", to: "D", label: "no" },
			{ from: "D", to: "B", label: null },
		]);
	});

	it("handles chained edges and comments", () => {
		const diagram = parseMermaid("graph LR\n%% a comment\nA --> B --> C");
		expect(diagram.diagramType).toBe("graph");
		expect(diagram.edges).toEqual([
			{ from: "A", to: "B", label: null },
			{ from: "B", to: "C", label: null },
		]);
	});

	it("extracts sequence participants and messages", () => {
		const diagram = parseMermaid(
			[
				"sequenceDiagram",
				"participant U as User",
				"participant S as Server",
				"U->>S: login",
				"S-->>U: token",
			].join("\n"),
		);
		expect(diagram.diagramType).toBe("sequenceDiagram");
		expect(diagram.nodes).toEqual([
			{ id: "U", label: "User" },
			{ id: "S", label: "Server" },
		]);
		expect(diagram.edges).toEqual([
			{ from: "U", to: "S", label: "login" },
			{ from: "S", to: "U", label: "token" },
		]);
	});

	it("returns an empty summary for empty input", () => {
		expect(parseMermaid("")).toEqual({ diagramType: null, nodes: [], edges: [] });
	});
});

describe("formatBytes", () => {
	it("formats sizes with units", () => {
		expect(formatBytes(0)).toBe("0 B");
		expect(formatBytes(512)).toBe("512 B");
		expect(formatBytes(2048)).toBe("2.0 KB");
		expect(formatBytes(5 * 1024 * 1024)).toBe("5.0 MB");
	});
});
