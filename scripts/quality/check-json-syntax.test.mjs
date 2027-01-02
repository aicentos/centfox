import { describe, expect, it } from "vitest";
import { findJsonProblem } from "./check-json-syntax.mjs";

describe("json syntax guard", () => {
	it("passes valid catalogs, including a UTF-8 BOM", () => {
		expect(findJsonProblem('{"gallery.hero.title": "我的设计"}')).toBeNull();
		expect(findJsonProblem('\uFEFF{"a": 1}')).toBeNull();
	});

	it("flags a missing comma between entries (v0.1.27 ui-design locales)", () => {
		const catalog = [
			"{",
			'\t"tool.vetd_assets": "设计配图"',
			'\t"toolCall.create.creating": "正在新建设计…"',
			"}",
		].join("\n");
		expect(findJsonProblem(catalog)).not.toBeNull();
	});

	it("flags truncated files", () => {
		expect(findJsonProblem('{"a": "b"')).not.toBeNull();
	});
});
