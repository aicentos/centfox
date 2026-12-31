import { describe, expect, it } from "vitest";
import { findBraceProblems } from "./check-css-syntax.mjs";

describe("css syntax guard", () => {
	it("passes balanced rules, ignoring braces in comments and strings", () => {
		const css = [
			"/* comment with } brace */",
			'.a::after { content: "}"; }',
			"@media (min-width: 1px) { .b { color: red; } }",
		].join("\n");
		expect(findBraceProblems(css)).toEqual([]);
	});

	it("flags orphan declarations left by a dropped selector (v0.1.25 styles.css)", () => {
		const css = [".a { visibility: hidden; }", "", "\tmask-image: none !important;", "}"].join("\n");
		expect(findBraceProblems(css)).toEqual(["line 4: closing brace without a matching opening brace"]);
	});

	it("flags unclosed opening braces", () => {
		expect(findBraceProblems(".a { color: red;")).toEqual(["end of file: 1 opening brace(s) never closed"]);
	});
});
