/**
 * Fail on JSON files that do not parse.
 *
 * A squash/merge that drops a comma in a plugin locale catalog
 * (centfox-ui-design zh/en, v0.1.27) makes the host skip the whole catalog
 * with only a warn log, so every `%key%` / `t("key")` in that plugin renders
 * as the raw key. TypeScript checks never parse JSON catalogs, so the damage
 * only surfaces in the running app. This guard catches that shape in
 * `check:guards` instead.
 *
 * Usage:
 *   bun run scripts/quality/check-json-syntax.mjs [file.json ...]
 * With no arguments it scans every .json under apps/ and packages/.
 */

import { existsSync } from "node:fs";
import { join } from "node:path";
import { fail, isDirectRun, ok, readText, rel, repoRoot, walkFiles } from "./lib.mjs";

/** Return a parse problem description, or null when the text is valid JSON. */
export function findJsonProblem(source) {
	try {
		JSON.parse(source.replace(/^\uFEFF/, ""));
		return null;
	} catch (error) {
		return error instanceof Error ? error.message : String(error);
	}
}

export function collectTargets(files = []) {
	if (files.length > 0) {
		return files
			.filter((file) => file.endsWith(".json"))
			.map((file) => join(repoRoot, file))
			.filter((file) => existsSync(file));
	}
	const targets = [];
	for (const dir of ["apps", "packages"]) {
		targets.push(...walkFiles(join(repoRoot, dir), { extensions: [".json"] }));
	}
	return targets.filter((file) => {
		const path = rel(file);
		return (
			!path.includes("/node_modules/") &&
			!path.includes("/dist/") &&
			!path.includes("/.next/") &&
			!path.includes("/.artifacts/")
		);
	});
}

export function main(args = process.argv.slice(2)) {
	const targets = collectTargets(args);
	let hits = 0;
	for (const file of targets) {
		let text;
		try {
			text = readText(file);
		} catch {
			continue;
		}
		const problem = findJsonProblem(text);
		if (problem) {
			hits += 1;
			fail(`[json-syntax] ${rel(file)} ${problem}`);
		}
	}
	if (hits === 0) {
		ok(`[json-syntax] ok (${targets.length} file(s))`);
	}
	return hits === 0 ? 0 : 1;
}

if (isDirectRun(import.meta.url)) {
	process.exit(main());
}
