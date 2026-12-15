/**
 * Pure helpers for the two agent-context interactions in this plugin:
 * audio/video time ranges and image regions. Kept DOM-free for unit tests.
 */

export interface TimeRange {
	startSec: number;
	endSec: number;
}

/**
 * Normalise a user-picked start/end pair: order them, clamp to
 * [0, duration] when duration is known, and reject empty/invalid ranges.
 */
export function normalizeTimeRange(
	startSec: number | null,
	endSec: number | null,
	duration: number,
): TimeRange | null {
	if (startSec === null || endSec === null) return null;
	if (!Number.isFinite(startSec) || !Number.isFinite(endSec)) return null;
	let start = Math.min(startSec, endSec);
	let end = Math.max(startSec, endSec);
	start = Math.max(0, start);
	if (Number.isFinite(duration) && duration > 0) end = Math.min(duration, end);
	if (end - start < 0.05) return null;
	return { startSec: round3(start), endSec: round3(end) };
}

function round3(value: number): number {
	return Math.round(value * 1000) / 1000;
}

export interface NormalizedRegion {
	x: number;
	y: number;
	width: number;
	height: number;
	unit: "normalized";
}

const MIN_REGION_SIZE = 0.005;

/** Rectangle from two corner points (any order), clamped into the unit box. */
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

/**
 * Convert a drag rectangle in viewport pixels to a normalized image region,
 * given the image's current transform (translate offset + scale over its
 * natural size). This is what makes box-select correct at any zoom/pan.
 */
export function viewportRectToImageRegion(
	rect: { x: number; y: number; width: number; height: number },
	offset: { x: number; y: number },
	scale: number,
	natural: { width: number; height: number },
): NormalizedRegion | null {
	if (scale <= 0 || natural.width <= 0 || natural.height <= 0) return null;
	const toNormalized = (px: number, py: number) => ({
		x: (px - offset.x) / (natural.width * scale),
		y: (py - offset.y) / (natural.height * scale),
	});
	return regionFromPoints(
		toNormalized(rect.x, rect.y),
		toNormalized(rect.x + rect.width, rect.y + rect.height),
	);
}

/** Inverse of the above for drawing the stored region back on screen. */
export function imageRegionToViewportRect(
	region: NormalizedRegion,
	offset: { x: number; y: number },
	scale: number,
	natural: { width: number; height: number },
): { x: number; y: number; width: number; height: number } {
	return {
		x: offset.x + region.x * natural.width * scale,
		y: offset.y + region.y * natural.height * scale,
		width: region.width * natural.width * scale,
		height: region.height * natural.height * scale,
	};
}
