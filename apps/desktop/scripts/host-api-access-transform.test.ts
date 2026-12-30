import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
	type HostApiAccessTransformOptions,
	resolveDefaultHostApiTransformOptions,
	rewriteHostApiAccess,
	transformHostApiAccess,
} from "./host-api-access-transform";

const desktopRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const defaultOptions = resolveDefaultHostApiTransformOptions(desktopRoot);

function rewrite(code: string, fileName = "view.ts"): string {
	const result = rewriteHostApiAccess(code, fileName);
	expect(result, "expected source to be rewritten").not.toBeNull();
	return result ?? "";
}

describe("rewriteHostApiAccess", () => {
	const cases: ReadonlyArray<[string, string, string]> = [
		["direct property access", "window.centfox.shell.openExternal('x');", "__centfoxHostApi.shell.openExternal('x');"],
		["optional property access after window", "window?.centfox.shell.openExternal('x');", "__centfoxHostApi.shell.openExternal('x');"],
		["optional chaining on centfox", "window.centfox?.appLifecycle?.whenReady();", "__centfoxHostApi?.appLifecycle?.whenReady();"],
		["double-quoted element access", "window[\"centfox\"].shell;", "__centfoxHostApi.shell;"],
		["single-quoted element access", "window['centfox'].shell;", "__centfoxHostApi.shell;"],
		["template literal element access", "window[`centfox`].shell;", "__centfoxHostApi.shell;"],
		[
			"type assertion on window",
			"(window as unknown as { centfox: { shell: unknown } }).centfox.shell;",
			"__centfoxHostApi.shell;",
		],
		["non-null assertion on window", "window!.centfox.shell;", "__centfoxHostApi.shell;"],
		["globalThis property access", "globalThis.centfox.shell;", "__centfoxHostApi.shell;"],
		["globalThis element access", "globalThis['centfox'].shell;", "__centfoxHostApi.shell;"],
		["self property access", "self.centfox.shell;", "__centfoxHostApi.shell;"],
		["object destructuring", "const { centfox } = window;", "const { centfox } = __centfoxHostWindow;"],
		["renamed destructuring", "const { centfox: host } = globalThis;", "const { centfox: host } = __centfoxHostWindow;"],
		["string-key destructuring", "const { 'centfox': host } = window;", "const { 'centfox': host } = __centfoxHostWindow;"],
		["destructuring assignment", "({ centfox } = window);", "({ centfox } = __centfoxHostWindow);"],
	];

	it.each(cases)("rewrites %s", (_label, code, expected) => {
		const rewritten = rewrite(code);
		expect(rewritten).toContain(
			'import { hostApi as __centfoxHostApi, hostWindow as __centfoxHostWindow } from "@shared/host-api";',
		);
		expect(rewritten).toContain(expected);
		expect(rewritten).not.toMatch(/window\s*(?:\?\.|!\.|\.)\s*centfox|window\s*\[\s*["'`]centfox/);
	});

	it("rewrites TSX modules", () => {
		const rewritten = rewrite(
			"export const View = () => <div>{window.centfox?.appLifecycle ? 'ready' : 'waiting'}</div>;",
			"View.tsx",
		);
		expect(rewritten).toContain("<div>{__centfoxHostApi?.appLifecycle ? 'ready' : 'waiting'}</div>");
	});

	it("leaves unrelated look-alikes and writes untouched", () => {
		const unaffected = [
			"const api = other.centfox;",
			"const api = something.window.centfox;",
			"const text = 'window.centfox';",
			"// window.centfox is mentioned in a comment",
			"window.centfox = replacement;",
			"delete window.centfox;",
		];
		for (const code of unaffected) {
			expect(rewriteHostApiAccess(code, "view.ts")).toBeNull();
		}
	});
});

describe("transformHostApiAccess filtering", () => {
	const options: HostApiAccessTransformOptions = defaultOptions;
	const source = "export const value = window.centfox.shell;";

	it("covers renderer files, non-TSX modules and workspace packages", () => {
		const ids = [
			resolve(options.repoRoot, "apps/desktop/src/renderer/main.tsx"),
			resolve(options.repoRoot, "apps/desktop/src/renderer/remote-desktop-host.ts"),
			resolve(options.repoRoot, "apps/desktop/src/renderer/shared/lib/renderer-suspend-guard.ts"),
			resolve(options.repoRoot, "packages/theme-ui/src/overlays/SomeView.tsx"),
			resolve(options.repoRoot, "apps/desktop/src/renderer/legacy.js"),
		];
		for (const id of ids) {
			expect(transformHostApiAccess(source, id, options)).not.toBeNull();
		}
	});

	it("skips the host-api module itself, tests, declarations, node_modules and non-source files", () => {
		const ids = [
			options.hostApiModule,
			resolve(options.repoRoot, "apps/desktop/src/renderer/main.test.tsx"),
			resolve(options.repoRoot, "apps/desktop/src/renderer/global.d.ts"),
			resolve(options.repoRoot, "node_modules/pkg/index.js"),
			resolve(options.repoRoot, "apps/desktop/src/renderer/styles.css"),
			resolve(options.repoRoot, "../outside/file.ts"),
		];
		for (const id of ids) {
			expect(transformHostApiAccess(source, id, options)).toBeNull();
		}
	});

	it("ignores modules that do not touch centfox and runs identically in dev and build", () => {
		const id = resolve(options.repoRoot, "apps/desktop/src/renderer/main.tsx");
		expect(transformHostApiAccess("export const value = window.location.href;", id, options)).toBeNull();
		const first = transformHostApiAccess(source, id, options);
		const second = transformHostApiAccess(source, `${id}?t=123`, options);
		expect(second).toEqual(first);
	});

	it("leaves no unhandled direct centfox access in renderer or theme sources", () => {
		const roots = [
			resolve(options.repoRoot, "apps/desktop/src/renderer"),
			resolve(options.repoRoot, "packages/theme-ui/src"),
		];
		const leftovers: string[] = [];
		for (const file of roots.flatMap(listSourceFiles)) {
			const original = readFileSync(file, "utf8");
			const transformed = transformHostApiAccess(original, file, options);
			if (!transformed) continue;
			if (rewriteHostApiAccess(transformed.code, file) !== null) leftovers.push(file);
		}
		expect(leftovers).toEqual([]);
	});
});

function listSourceFiles(directory: string): string[] {
	const files: string[] = [];
	for (const entry of readdirSync(directory, { withFileTypes: true })) {
		const fullPath = join(directory, entry.name);
		if (entry.isDirectory()) {
			if (entry.name === "node_modules") continue;
			files.push(...listSourceFiles(fullPath));
			continue;
		}
		if (!/\.[cm]?[jt]sx?$/i.test(entry.name)) continue;
		if (/\.(?:test|spec)\.[cm]?[jt]sx?$/i.test(entry.name) || /\.d\.[cm]?ts$/i.test(entry.name)) continue;
		files.push(fullPath);
	}
	return files;
}
