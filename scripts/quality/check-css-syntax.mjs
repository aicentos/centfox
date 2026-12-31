/**
 * Fail on unbalanced braces in CSS sources.
 *
 * A squash/merge that drops a selector (or a whole rule head) leaves orphan
 * declarations and a stray `}` behind. TypeScript checks and unit tests never
 * parse CSS, so the damage only surfaces when Vite/Tailwind builds the
 * renderer — i.e. in every platform's release build at once (v0.1.25).
 * This guard catches that shape in `check:guards` instead.
 *
 * Usage:
 *   bun run scripts/quality/check-css-syntax.mjs [file.css ...]
 * With no arguments it scans every .css under apps/ and packages/.
 */

import { existsSync } from "node:fs";
import { join } from "node:path";
import { fail, isDirectRun, ok, readText, rel, repoRoot, walkFiles } from "./lib.mjs";

/** Blank out comments and strings (keeping newlines) so braces inside them don't count. */
export function stripCommentsAndStrings(source) {
	return source
		.replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, " "))
		.replace(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g, (match) => " ".repeat(match.length));
}

/** Return a list of brace-balance problems with 1-based line numbers. */
export function findBraceProblems(source) {
	const problems = [];
	let depth = 0;
	const lines = stripCommentsAndStrings(source).split("\n");
	for (let index = 0; index < lines.length; index += 1) {
		for (const char of lines[index]) {
			if (char === "{") depth += 1;
			if (char === "}") {
				depth -= 1;
				if (depth < 0) {
					problems.push(`line ${index + 1}: closing brace without a matching opening brace`);
					depth = 0;
				}
			}
		}
	}
	if (depth > 0) problems.push(`end of file: ${depth} opening brace(s) never closed`);
	return problems;
}

export function collectTargets(files = []) {
	if (files.length > 0) {
		return files
			.filter((file) => file.endsWith(".css"))
			.map((file) => join(repoRoot, file))
			.filter((file) => existsSync(file));
	}
	const targets = [];
	for (const dir of ["apps", "packages"]) {
		targets.push(...walkFiles(join(repoRoot, dir), { extensions: [".css"] }));
	}
	return targets.filter((file) => {
		const path = rel(file);
		return !path.includes("/node_modules/") && !path.includes("/dist/") && !path.includes("/.next/");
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
		for (const problem of findBraceProblems(text)) {
			hits += 1;
			fail(`[css-syntax] ${rel(file)} ${problem}`);
		}
	}
	if (hits === 0) {
		ok(`[css-syntax] ok (${targets.length} file(s))`);
		return 0;
	}
	return 1;
}

if (isDirectRun(import.meta.url)) {
	process.exit(main());
}
