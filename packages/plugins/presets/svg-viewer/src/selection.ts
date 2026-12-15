/** Pure helpers for SVG box-select + source text selection. */

export interface NormalizedRegion {
	x: number;
	y: number;
	width: number;
	height: number;
	unit: "normalized";
}

const MIN_REGION_SIZE = 0.005;

function round3(value: number): number {
	return Math.round(value * 1000) / 1000;
}

/** Rectangle from two normalized corner points, clamped into the unit box. */
export function regionFromPoints(
	a: { x: number; y: number },
	b: { x: number; y: number },
): NormalizedRegion | null {
	const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
	const x1 = clamp01(Math.min(a.x, b.x));
	const x2 = clamp01(Math.max(a.x, b.x));
	const y1 = clamp01(Math.min(a.y, b.y));
	const y2 = clamp01(Math.max(a.y, b.y));
	if (x2 - x1 < MIN_REGION_SIZE || y2 - y1 < MIN_REGION_SIZE) return null;
	return {
		x: round3(x1),
		y: round3(y1),
		width: round3(x2 - x1),
		height: round3(y2 - y1),
		unit: "normalized",
	};
}

export interface SvgViewBox {
	minX: number;
	minY: number;
	width: number;
	height: number;
}

/** Parse the root <svg viewBox="…">, or width/height as a fallback box. */
export function parseSvgViewBox(source: string): SvgViewBox | null {
	const svgTag = /<svg\b[^>]*>/i.exec(source)?.[0];
	if (!svgTag) return null;
	const viewBox = /\bviewBox\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(svgTag);
	const raw = viewBox?.[1] ?? viewBox?.[2];
	if (raw) {
		const parts = raw.trim().split(/[\s,]+/).map(Number);
		if (parts.length === 4 && parts.every(Number.isFinite) && parts[2] > 0 && parts[3] > 0) {
			return { minX: parts[0], minY: parts[1], width: parts[2], height: parts[3] };
		}
	}
	const width = Number(/\bwidth\s*=\s*"?([\d.]+)/i.exec(svgTag)?.[1]);
	const height = Number(/\bheight\s*=\s*"?([\d.]+)/i.exec(svgTag)?.[1]);
	if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) {
		return { minX: 0, minY: 0, width, height };
	}
	return null;
}

/** Human/agent-readable description of a region in viewBox units. */
export function describeRegion(region: NormalizedRegion, viewBox: SvgViewBox | null): string {
	if (!viewBox) {
		return `SVG region x=${region.x} y=${region.y} width=${region.width} height=${region.height} (normalized)`;
	}
	const fmt = (value: number) => Math.round(value * 100) / 100;
	return (
		`SVG region x=${fmt(viewBox.minX + region.x * viewBox.width)} ` +
		`y=${fmt(viewBox.minY + region.y * viewBox.height)} ` +
		`width=${fmt(region.width * viewBox.width)} height=${fmt(region.height * viewBox.height)} ` +
		`(viewBox ${viewBox.minX} ${viewBox.minY} ${viewBox.width} ${viewBox.height})`
	);
}

/** 1-based line/column range for a character-offset selection. */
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
		return { line: before.split("\n").length, column: offset - before.lastIndexOf("\n") };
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
