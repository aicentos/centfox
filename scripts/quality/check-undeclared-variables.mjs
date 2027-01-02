/**
 * 未声明变量守卫：移植拼接损坏最常见的形态是 import/解构声明被删、调用点还在，
 * 运行时直接 ReferenceError（0.1.25/0.1.26 白屏即 host-api 漏导入 config-cache）。
 * 根 biome.json 的 includes 只含 .ts、漏 .tsx，check:lint 又只查变更文件，
 * 所以这里用独立配置对 desktop + packages 的 ts/tsx 全量查 noUndeclaredVariables。
 */
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { isDirectRun, repoRoot } from "./lib.mjs";

function collectSourceFiles(dir, out) {
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		if (entry.name === "node_modules") continue;
		const path = join(dir, entry.name);
		if (entry.isDirectory()) collectSourceFiles(path, out);
		else if (/\.(?:ts|tsx)$/u.test(entry.name)) out.push(relative(repoRoot, path));
	}
	return out;
}

function defaultTargets() {
	const files = collectSourceFiles(join(repoRoot, "apps/desktop/src"), []);
	for (const entry of readdirSync(join(repoRoot, "packages"), { withFileTypes: true })) {
		if (!entry.isDirectory()) continue;
		const src = join(repoRoot, "packages", entry.name, "src");
		if (existsSync(src)) collectSourceFiles(src, files);
	}
	return files;
}

export function main(args = process.argv.slice(2)) {
	const targets = args.length > 0 ? args : defaultTargets();
	const biome = join(repoRoot, "node_modules/.bin/biome");
	// 文件清单很长，分批传参避免命令行溢出。
	for (let index = 0; index < targets.length; index += 800) {
		const batch = targets.slice(index, index + 800);
		const result = spawnSync(
			biome,
			[
				"lint",
				"--config-path=scripts/quality/biome-undeclared.json",
				"--only=lint/correctness/noUndeclaredVariables",
				"--max-diagnostics=200",
				"--no-errors-on-unmatched",
				...batch,
			],
			{ cwd: repoRoot, stdio: "inherit", shell: false },
		);
		if (result.error) {
			console.error(`[undeclared-variables] failed to run biome: ${result.error.message}`);
			return 1;
		}
		if (result.status !== 0) return result.status ?? 1;
	}
	console.log(`[undeclared-variables] ok (${targets.length} file(s))`);
	return 0;
}

if (isDirectRun(import.meta.url)) {
	process.exit(main());
}
