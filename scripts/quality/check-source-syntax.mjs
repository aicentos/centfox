/**
 * Fail on unparseable TypeScript sources and duplicate top-level declarations.
 *
 * A squash/merge that splices two file versions together can drop a chunk
 * (class head, function signature, interface tail) or duplicate a block.
 * Desktop type checks never parse preset plugin sources, so the damage only
 * surfaces when build-presets runs inside every platform's release build at
 * once (v0.1.25: farsight companion/quick-rules, git index, ui-design
 * style-action). This guard catches that shape in `check:guards` instead.
 *
 * Usage:
 *   bun run scripts/quality/check-source-syntax.mjs [file.ts ...]
 * With no arguments it scans every .ts/.tsx/.mts under apps/ and packages/.
 */

import { existsSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { fail, isDirectRun, ok, readText, rel, repoRoot, walkFiles } from "./lib.mjs";

const EXTENSIONS = [".ts", ".tsx", ".mts"];

/** Return parse + duplicate-declaration problems with 1-based line numbers. */
export function findSourceProblems(source, fileName = "source.ts") {
	const kind = fileName.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
	const sourceFile = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, kind);
	const problems = [];
	const lineOf = (pos) => sourceFile.getLineAndCharacterOfPosition(pos).line + 1;
	for (const diagnostic of sourceFile.parseDiagnostics) {
		const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, " ");
		problems.push(`line ${lineOf(diagnostic.start ?? 0)}: ${message}`);
	}
	// Duplicate top-level value declarations are the other splice shape:
	// the same function/const/class block pasted twice parses fine but
	// Rollup/esbuild reject it at bundle time. Interfaces and type aliases
	// may legally merge, so they are not checked.
	const declared = new Map();
	const record = (name, pos) => {
		if (!name) return;
		if (declared.has(name)) {
			problems.push(
				`line ${lineOf(pos)}: duplicate top-level declaration "${name}" (first at line ${declared.get(name)})`,
			);
		} else {
			declared.set(name, lineOf(pos));
		}
	};
	for (const statement of sourceFile.statements) {
		if (ts.isFunctionDeclaration(statement)) {
			// Overload signatures have no body and may repeat the name.
			if (statement.body) record(statement.name?.text, statement.getStart(sourceFile));
		} else if (ts.isClassDeclaration(statement) || ts.isEnumDeclaration(statement)) {
			record(statement.name?.text, statement.getStart(sourceFile));
		} else if (ts.isVariableStatement(statement)) {
			for (const declaration of statement.declarationList.declarations) {
				if (ts.isIdentifier(declaration.name)) record(declaration.name.text, declaration.getStart(sourceFile));
			}
		}
	}
	return problems;
}

export function collectTargets(files = []) {
	if (files.length > 0) {
		return files
			.filter((file) => EXTENSIONS.some((ext) => file.endsWith(ext)) && !file.endsWith(".d.ts"))
			.map((file) => join(repoRoot, file))
			.filter((file) => existsSync(file));
	}
	const targets = [];
	for (const dir of ["apps", "packages"]) {
		targets.push(...walkFiles(join(repoRoot, dir), { extensions: EXTENSIONS }));
	}
	return targets.filter((file) => {
		const path = rel(file);
		return (
			!path.endsWith(".d.ts") &&
			!path.includes("/node_modules/") &&
			!path.includes("/dist/") &&
			!path.includes("/.next/")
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
		for (const problem of findSourceProblems(text, rel(file))) {
			hits += 1;
			fail(`[source-syntax] ${rel(file)} ${problem}`);
		}
	}
	if (hits === 0) {
		ok(`[source-syntax] ok (${targets.length} file(s))`);
		return 0;
	}
	return 1;
}

if (isDirectRun(import.meta.url)) {
	process.exit(main());
}
