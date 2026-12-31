import { describe, expect, it } from "vitest";
import { findSourceProblems } from "./check-source-syntax.mjs";

describe("source syntax guard", () => {
	it("passes valid sources, including merged interfaces", () => {
		const source = [
			"interface Run { active: boolean }",
			"interface Run { planError?: string }",
			"export function go(): number { return 1; }",
		].join("\n");
		expect(findSourceProblems(source)).toEqual([]);
	});

	it("flags a class head dropped by a merge splice (v0.1.25 farsight companion)", () => {
		const source = ["interface Run {", "\tactive: boolean;", "\t\tconst outcome = await this.runRounds();", "}"].join(
			"\n",
		);
		expect(findSourceProblems(source).length).toBeGreaterThan(0);
	});

	it("flags duplicate top-level blocks pasted twice (v0.1.25 git index)", () => {
		const source = [
			"function lazySurface() { return null; }",
			"const GitPanel = lazySurface();",
			"function lazySurface() { return null; }",
			"const GitPanel = lazySurface();",
		].join("\n");
		const problems = findSourceProblems(source);
		expect(problems).toHaveLength(2);
		expect(problems[0]).toContain('duplicate top-level declaration "lazySurface"');
	});
});
