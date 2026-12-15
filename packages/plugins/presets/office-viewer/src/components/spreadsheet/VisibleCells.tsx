import type { JSX } from "react";
import { createCellKey } from "./cellKeys";
import { isCellInRange, type CellRange } from "./selection";
import { getColumnLeft, getColumnWidth, getRowHeight, getRowTop } from "./sheetGeometry";
import type { SheetModel, VisibleRange } from "./types";

export function VisibleCells({
	sheet,
	visible,
	selection,
	onCellPointerDown,
	onCellPointerEnter,
}: {
	sheet: SheetModel;
	visible: VisibleRange;
	selection: CellRange | null;
	onCellPointerDown: (row: number, column: number, extend: boolean) => void;
	onCellPointerEnter: (row: number, column: number) => void;
}): JSX.Element {
	const cells: JSX.Element[] = [];
	for (let row = visible.startRow; row < visible.endRow; row++) {
		for (let column = visible.startColumn; column < visible.endColumn; column++) {
			const key = createCellKey(row, column);
			if (sheet.coveredCells.has(key)) continue;
			const cell = sheet.cells.get(key);
			const selected = isCellInRange(selection, row, column);
			cells.push(
				<div
					key={key}
					title={cell?.title ?? ""}
					data-row={row}
					data-column={column}
					aria-selected={selected}
					className={`absolute overflow-hidden whitespace-nowrap border-b border-r border-[var(--border)] px-2 text-[12px] leading-7 text-[var(--foreground)] select-none ${
						selected
							? "bg-[color-mix(in_srgb,var(--primary)_18%,var(--background))]"
							: "bg-[var(--background)]"
					}`}
					style={{
						left: getColumnLeft(sheet, column),
						top: getRowTop(sheet, row),
						width: getSpannedWidth(sheet, column, cell?.colSpan ?? 1),
						height: getSpannedHeight(sheet, row, cell?.rowSpan ?? 1),
					}}
					onPointerDown={(event) => {
						if (event.button !== 0) return;
						event.preventDefault();
						onCellPointerDown(row, column, event.shiftKey);
					}}
					onPointerEnter={() => onCellPointerEnter(row, column)}
				>
					{cell?.value ?? ""}
				</div>,
			);
		}
	}
	return <>{cells}</>;
}

function getSpannedWidth(sheet: SheetModel, column: number, colSpan: number): number {
	let width = 0;
	for (let offset = 0; offset < colSpan; offset++) width += getColumnWidth(sheet, column + offset);
	return width;
}

function getSpannedHeight(sheet: SheetModel, row: number, rowSpan: number): number {
	let height = 0;
	for (let offset = 0; offset < rowSpan; offset++) height += getRowHeight(sheet, row + offset);
	return height;
}
