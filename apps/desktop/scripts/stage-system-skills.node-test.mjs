import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { skillPresetsDir, stageSystemSkills } from "./stage-system-skills.mjs";

// manifest 与 skill 目录分开维护：上游同步只带入 manifest 条目、漏带技能目录时，
// 只有打包阶段的 stageSystemSkills 会炸（desktop-packaged 三平台全红）。
// 在 contract 阶段先跑一遍 staging，让这类漏移植在几秒内暴露。
test("every registered builtin skill stages with its SKILL.md", () => {
	const manifest = JSON.parse(readFileSync(join(skillPresetsDir, "skills-manifest.json"), "utf8"));
	const targetDir = mkdtempSync(join(tmpdir(), "centfox-system-skills-"));
	try {
		const count = stageSystemSkills(targetDir, "test");
		assert.ok(count > 0);
		for (const [name, entry] of Object.entries(manifest)) {
			if (entry.enabled === false) continue;
			if (process.env.CENTFOX_CLOUD_ENABLED !== "true" && entry.requiresCloud === true) continue;
			assert.ok(existsSync(join(targetDir, name, "SKILL.md")), `${name} staged without SKILL.md`);
		}
	} finally {
		rmSync(targetDir, { recursive: true, force: true });
	}
});
