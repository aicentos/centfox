// 把 docs-site 静态导出（apps/docs-site/out）合并进官网 dist 的 docs/ 子目录。
//
// 导出产物里中文页在 zh/、英文页在 en/，但页面内链接已是 /docs/... 与
// /docs/en/... 口径（hideLocale: default-locale）。合并时把 zh/ 内容提到
// docs/ 根，en/ 保留，其余（_next、llms.txt、sitemap 等）原样拷贝。
// 用法：node scripts/deploy/merge-docs-static.mjs [outDir] [distDir]
import { cpSync, existsSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";

const outDir = resolve(process.argv[2] ?? "apps/docs-site/out");
const distDir = resolve(process.argv[3] ?? "website/dist");
const target = join(distDir, "docs");

if (!existsSync(join(outDir, "zh", "index.html"))) {
	console.error(`docs 静态导出不存在或不完整：${join(outDir, "zh", "index.html")}`);
	process.exit(1);
}
if (!existsSync(join(distDir, "index.html"))) {
	console.error(`官网 dist 不存在：${join(distDir, "index.html")}，先构建官网`);
	process.exit(1);
}

rmSync(target, { recursive: true, force: true });
cpSync(outDir, target, { recursive: true });
cpSync(join(outDir, "zh"), target, { recursive: true });
rmSync(join(target, "zh"), { recursive: true, force: true });

for (const required of ["index.html", "en/index.html", "llms.txt", "llms-full.txt", "sitemap.xml"]) {
	if (!existsSync(join(target, required))) {
		console.error(`合并后缺少 docs/${required}`);
		process.exit(1);
	}
}
console.log(`docs 已合并到 ${target}`);
