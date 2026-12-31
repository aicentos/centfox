/**
 * Fail when a renderer-reachable coding-agent entry can pull the
 * `@centfox/runtime-core` or `@centfox/ai` main barrel into the browser bundle.
 *
 * The renderer value-imports `@centfox/coding-agent/session-extensions` and
 * `function-extensions`. Those barrels re-export feature runtimes, so a single
 * value import from a main barrel anywhere in their value graph drags the
 * whole runtime-core -> ai provider graph (including dynamically imported
 * Node SDKs such as @smithy/node-http-handler) into Vite's browser build,
 * which then fails on every platform at release time (v0.1.25:
 * goal-runtime imported ConversationDocumentBranchEntryTracker from
 * "@centfox/runtime-core" instead of the conversation subpath).
 *
 * Type-only imports are erased and subpath imports stay light, so only
 * value imports of the exact main entries are flagged. The walk follows
 * value import/export edges only, mirroring what Rollup must include.
 */

import { existsSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import ts from "typescript";
import { fail, isDirectRun, ok, readText, rel, repoRoot } from "./lib.mjs";

const ENTRIES = [
	"packages/coding-agent/src/public-api/session-extensions.ts",
	"packages/coding-agent/src/public-api/function-extensions.ts",
];
const FORBIDDEN = new Set(["@centfox/runtime-core", "@centfox/ai"]);

/** Value edges of one module: [{ specifier, line }] for import/export-from. */
export function valueEdges(source, fileName = "source.ts") {
	const sourceFile = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
	const edges = [];
	for (const statement of sourceFile.statements) {
		if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) continue;
		if (!statement.moduleSpecifier || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
		if (ts.isImportDeclaration(statement) ? statement.importClause?.isTypeOnly : statement.isTypeOnly) continue;
		const named = ts.isImportDeclaration(statement) ? statement.importClause?.namedBindings : statement.exportClause;
		if (named && (ts.isNamedImports(named) || ts.isNamedExports(named))) {
			const hasValue = named.elements.some((element) => !element.isTypeOnly);
			// A default import alongside all-type named imports is still a value edge.
			const hasDefault = ts.isImportDeclaration(statement) && statement.importClause?.name;
			if (!hasValue && !hasDefault) continue;
		}
		edges.push({
			specifier: statement.moduleSpecifier.text,
			line: sourceFile.getLineAndCharacterOfPosition(statement.getStart(sourceFile)).line + 1,
		});
	}
	return edges;
}

function resolveRelative(fromFile, specifier) {
	const base = normalize(join(dirname(fromFile), specifier));
	const candidates = [base.endsWith(".js") ? `${base.slice(0, -3)}.ts` : base, `${base}.ts`, join(base, "index.ts")];
	return candidates.find((candidate) => existsSync(candidate));
}

export function findViolations(entries = ENTRIES) {
	const violations = [];
	const visited = new Set();
	const queue = entries.map((entry) => join(repoRoot, entry));
	while (queue.length > 0) {
		const file = queue.shift();
		if (visited.has(file) || !existsSync(file)) continue;
		visited.add(file);
		for (const edge of valueEdges(readText(file), rel(file))) {
			if (FORBIDDEN.has(edge.specifier)) {
				violations.push(`${rel(file)}:${edge.line} value-imports "${edge.specifier}" main barrel`);
			} else if (edge.specifier.startsWith(".")) {
				const target = resolveRelative(file, edge.specifier);
				if (target) queue.push(target);
			}
		}
	}
	return { violations, visited: visited.size };
}

export function main() {
	const { violations, visited } = findViolations();
	for (const violation of violations) fail(`[renderer-reachable-imports] ${violation}`);
	if (violations.length === 0) {
		ok(`[renderer-reachable-imports] ok (${visited} module(s) reachable from renderer entries)`);
		return 0;
	}
	return 1;
}

if (isDirectRun(import.meta.url)) {
	process.exit(main());
}
