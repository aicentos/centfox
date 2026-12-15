import { describe, expect, it } from "vitest";
import { computeTextRange, describeRegion, parseSvgViewBox, regionFromPoints } from "./selection";

describe("svg selection helpers", () => {
	it("normalises and clamps box-select corners", () => {
		expect(regionFromPoints({ x: 0.75, y: 0.5 }, { x: 0.25, y: 1.2 })).toEqual({
			x: 0.25,
			y: 0.5,
			width: 0.5,
			height: 0.5,
			unit: "normalized",
		});
		expect(regionFromPoints({ x: 0.1, y: 0.1 }, { x: 0.102, y: 0.9 })).toBeNull();
	});

	it("parses viewBox and describes regions in viewBox units", () => {
		const source = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-10 20 200 100"></svg>';
		const viewBox = parseSvgViewBox(source);
		expect(viewBox).toEqual({ minX: -10, minY: 20, width: 200, height: 100 });
		const region = regionFromPoints({ x: 0.25, y: 0.5 }, { x: 0.75, y: 1 });
		if (!region || !viewBox) throw new Error("expected region + viewBox");
		expect(describeRegion(region, viewBox)).toBe(
			"SVG region x=40 y=70 width=100 height=50 (viewBox -10 20 200 100)",
		);
		expect(parseSvgViewBox('<svg width="48" height="24"></svg>')).toEqual({
			minX: 0,
			minY: 0,
			width: 48,
			height: 24,
		});
		expect(parseSvgViewBox("<div></div>")).toBeNull();
	});

	it("maps source offsets to line/column", () => {
		expect(computeTextRange("<svg>\n<rect/>\n</svg>", 6, 12)).toMatchObject({
			startLine: 2,
			startColumn: 1,
			endLine: 2,
			endColumn: 7,
		});
	});
});
