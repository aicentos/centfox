import { describe, expect, it } from "vitest";
import { pickActiveHeading, readingProgress } from "../lib/motion";

describe("readingProgress", () => {
	it("maps scroll position to 0..1 and clamps", () => {
		expect(readingProgress(0, 2000, 1000)).toBe(0);
		expect(readingProgress(500, 2000, 1000)).toBe(0.5);
		expect(readingProgress(1500, 2000, 1000)).toBe(1);
		expect(readingProgress(-50, 2000, 1000)).toBe(0);
	});

	it("treats a document shorter than the viewport as fully read", () => {
		expect(readingProgress(0, 800, 1000)).toBe(1);
	});
});

describe("pickActiveHeading", () => {
	it("returns the last heading above the probe line", () => {
		expect(pickActiveHeading([100, 400, 900], 450)).toBe(1);
		expect(pickActiveHeading([100, 400, 900], 900)).toBe(2);
	});

	it("returns -1 before the first heading and for empty lists", () => {
		expect(pickActiveHeading([100, 400], 50)).toBe(-1);
		expect(pickActiveHeading([], 500)).toBe(-1);
	});
});
