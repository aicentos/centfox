import { describe, expect, it } from "vitest";
import { encodeColumnLabel } from "./cellKeys";
import {
	buildSheetSelectionText,
	cellRangeLabel,
	isCellInRange,
	normalizeCellRange,
} from "./selection";
import type { SheetModel } from "./types";

function sheetWith(cells: Record<string, string>): SheetModel {
	return {
		name: "预算",
		cells: new Map(
			Object.entries(cells).map(([key, value]) => [
				key,
				{ value, title: value, colSpan: 1, rowSpan: 1 },
			]),
		),
		coveredCells: new Set(),
		merges: [],
		rowHeights: new Map(),
		columnWidths: new Map(),
		rowCount: 100,
		columnCount: 26,
	};
}

describe("spreadsheet selection", () => {
	it("encodes column labels past Z", () => {
		expect([0, 25, 26, 51, 52].map(encodeColumnLabel)).toEqual(["A", "Z", "AA", "AZ", "BA"]);
	});

	it("normalises a backwards drag and labels it in A1 form", () => {
		const range = normalizeCellRange({ row: 4, column: 3 }, { row: 1, column: 1 });
		expect(range).toEqual({ startRow: 1, startColumn: 1, endRow: 4, endColumn: 3 });
		expect(cellRangeLabel(range)).toBe("B2:D5");
		expect(cellRangeLabel(normalizeCellRange({ row: 0, column: 0 }, { row: 0, column: 0 }))).toBe(
			"A1",
		);
		expect(isCellInRange(range, 4, 3)).toBe(true);
		expect(isCellInRange(range, 0, 1)).toBe(false);
		expect(isCellInRange(null, 1, 1)).toBe(false);
	});

	it("renders the rectangle as TSV with sheet/range header and empty cells kept", () => {
		const sheet = sheetWith({ "0:0": "名称", "0:1": "金额", "1:0": "房租", "2:1": "3000" });
		const text = buildSheetSelectionText(
			sheet,
			{ startRow: 0, startColumn: 0, endRow: 2, endColumn: 1 },
			"sel-9",
		);
		expect(text).toBe(
			[
				"<!-- centfox:table-selection id=sel-9 sheet=预算 range=A1:B3 -->",
				"名称\t金额",
				"房租\t",
				"\t3000",
			].join("\n"),
		);
	});
});
