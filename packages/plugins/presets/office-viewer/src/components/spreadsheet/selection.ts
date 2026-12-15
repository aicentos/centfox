import { cellAddress, createCellKey } from "./cellKeys";
import type { SheetModel } from "./types";

/** Inclusive 0-based cell rectangle. */
export interface CellRange {
	startRow: number;
	startColumn: number;
	endRow: number;
	endColumn: number;
}

export function normalizeCellRange(
	anchor: { row: number; column: number },
	focus: { row: number; column: number },
): CellRange {
	return {
		startRow: Math.min(anchor.row, focus.row),
		startColumn: Math.min(anchor.column, focus.column),
		endRow: Math.max(anchor.row, focus.row),
		endColumn: Math.max(anchor.column, focus.column),
	};
}

export function cellRangeLabel(range: CellRange): string {
	const from = cellAddress(range.startRow, range.startColumn);
	const to = cellAddress(range.endRow, range.endColumn);
	return from === to ? from : `${from}:${to}`;
}

export function isCellInRange(range: CellRange | null, row: number, column: number): boolean {
	return (
		range !== null &&
		row >= range.startRow &&
		row <= range.endRow &&
		column >= range.startColumn &&
		column <= range.endColumn
	);
}

const MAX_SELECTION_CELLS = 10_000;

/**
 * TSV rendering of a selected rectangle for `host.sendToAgent`, with the
 * sheet name and A1 range as a header line. Oversized selections are
 * truncated row-wise with an explicit marker instead of flooding context.
 */
export function buildSheetSelectionText(
	sheet: SheetModel,
	range: CellRange,
	selectionId: string,
): string {
	const lines = [
		`<!-- centfox:table-selection id=${selectionId} sheet=${sheet.name} range=${cellRangeLabel(range)} -->`,
	];
	let cells = 0;
	let truncated = false;
	for (let row = range.startRow; row <= range.endRow && !truncated; row += 1) {
		const values: string[] = [];
		for (let column = range.startColumn; column <= range.endColumn; column += 1) {
			cells += 1;
			if (cells > MAX_SELECTION_CELLS) {
				truncated = true;
				break;
			}
			const value = sheet.cells.get(createCellKey(row, column))?.value ?? "";
			values.push(value.replace(/[\t\r\n]+/g, " "));
		}
		if (values.length > 0) lines.push(values.join("\t"));
	}
	if (truncated) lines.push(`… (truncated at ${MAX_SELECTION_CELLS} cells)`);
	return lines.join("\n");
}
