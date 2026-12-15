import { describe, expect, it } from "vitest";
import {
	imageRegionToViewportRect,
	normalizeTimeRange,
	regionFromPoints,
	viewportRectToImageRegion,
} from "./agent-context";

describe("normalizeTimeRange", () => {
	it("orders, clamps to duration and rejects empty ranges", () => {
		expect(normalizeTimeRange(30, 10, 60)).toEqual({ startSec: 10, endSec: 30 });
		expect(normalizeTimeRange(-5, 90, 60)).toEqual({ startSec: 0, endSec: 60 });
		expect(normalizeTimeRange(10, 10, 60)).toBeNull();
		expect(normalizeTimeRange(null, 10, 60)).toBeNull();
		expect(normalizeTimeRange(5, 8, Number.NaN)).toEqual({ startSec: 5, endSec: 8 });
	});
});

describe("image regions", () => {
	it("normalises corner order and clamps to the unit box", () => {
		expect(regionFromPoints({ x: 0.8, y: 0.9 }, { x: 0.2, y: -0.1 })).toEqual({
			x: 0.2,
			y: 0,
			width: 0.6,
			height: 0.9,
			unit: "normalized",
		});
		expect(regionFromPoints({ x: 0.5, y: 0.5 }, { x: 0.501, y: 0.9 })).toBeNull();
	});

	it("converts viewport drags at any zoom/pan and round-trips", () => {
		const natural = { width: 1000, height: 500 };
		const offset = { x: 100, y: 50 };
		const scale = 0.5; // image displayed at 500x250 starting at (100,50)
		const region = viewportRectToImageRegion(
			{ x: 200, y: 100, width: 250, height: 125 },
			offset,
			scale,
			natural,
		);
		expect(region).toEqual({ x: 0.2, y: 0.2, width: 0.5, height: 0.5, unit: "normalized" });
		if (!region) throw new Error("region expected");
		expect(imageRegionToViewportRect(region, offset, scale, natural)).toEqual({
			x: 200,
			y: 100,
			width: 250,
			height: 125,
		});
		// A drag entirely outside the image selects nothing.
		expect(
			viewportRectToImageRegion({ x: 0, y: 0, width: 50, height: 40 }, offset, scale, natural),
		).toBeNull();
	});
});
