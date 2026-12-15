export function createCellKey(row: number, column: number): string {
	return `${row}:${column}`;
}

/** 0-based column index -> spreadsheet label (0=A, 25=Z, 26=AA). */
export function encodeColumnLabel(column: number): string {
	let label = "";
	let value = column;
	do {
		label = String.fromCharCode(65 + (value % 26)) + label;
		value = Math.floor(value / 26) - 1;
	} while (value >= 0);
	return label;
}

export function cellAddress(row: number, column: number): string {
	return `${encodeColumnLabel(column)}${row + 1}`;
}
