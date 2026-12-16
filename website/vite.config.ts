import { existsSync, readFileSync } from "node:fs";
import react from "@vitejs/plugin-react";
import { defineConfig, type Connect, type Plugin } from "vite";
import { renderPage, renderVersionPage, resources, type ChangelogEntry, type ReleasePageEntry } from "./discovery";
import { ROUTES, versionFromPath, type RoutePath } from "./src/app/pages";

function matchRoute(url: string): RoutePath | undefined {
	const path = url.split("?")[0].replace(/\/+$/, "") || "/";
	return ROUTES.find((route) => route === path);
}

/** RSS 数据源：仓库根 CHANGELOG 的版本条目（标题行日期 + 首条要点作摘要）。 */
function changelogEntries(): ChangelogEntry[] {
	try {
		const text = readFileSync(new URL("../CHANGELOG.md", import.meta.url), "utf8");
		const entries: ChangelogEntry[] = [];
		for (const match of text.matchAll(/^## \[([\d.]+)\] - (\d{4}-\d{2}-\d{2})\n\n- (.+)$/gm)) {
			entries.push({ version: match[1], date: match[2], summary: match[3].replaceAll("`", "") });
		}
		return entries;
	} catch {
		return [];
	}
}

/** 版本页数据源：CHANGELOG 登记的正式版本 × .github/release-notes 正文（上游旧版号不生成）。 */
function releasePages(changelog: ChangelogEntry[]): ReleasePageEntry[] {
	return changelog.flatMap((entry) => {
		const file = new URL(`../.github/release-notes/v${entry.version}.md`, import.meta.url);
		if (!existsSync(file)) return [];
		return [{ version: entry.version, date: entry.date, body: readFileSync(file, "utf8") }];
	});
}

function discoveryPlugin(): Plugin {
	const changelog = changelogEntries();
	const releases = releasePages(changelog);
	const files = resources(changelog, undefined, releases);
	const serve: Connect.NextHandleFunction = (req, res, next) => {
		const path = (req.url ?? "/").split("?")[0];
		const content = files.get(path);
		if (!content) return next();
		const type = path.endsWith("rss.xml") ? "application/rss+xml" : path.endsWith(".xml") ? "application/xml" : path.endsWith(".md") ? "text/markdown" : "text/plain";
		res.setHeader("Content-Type", type + "; charset=utf-8");
		res.end(content);
	};

	return {
		name: "centfox-discovery",
		configureServer(server) {
			server.middlewares.use(serve);
		},
		configurePreviewServer(server) {
			server.middlewares.use(serve);
			server.middlewares.use((req, _res, next) => {
				const route = matchRoute(req.url ?? "/");
				const version = versionFromPath((req.url ?? "/").split("?")[0]);
				if (version) req.url = `/download/${version}/index.html`;
				else if (route && route !== "/") req.url = route + "/index.html";
				next();
			});
		},
		transformIndexHtml(html, ctx) {
			// 开发时从原始请求定位页面，生产环境等入口资源带上哈希后再展开。
			if (ctx.server) {
				const version = versionFromPath((ctx.originalUrl ?? ctx.path).split("?")[0]);
				const index = releases.findIndex((entry) => entry.version === version);
				if (index >= 0) {
					return renderVersionPage(html, releases[index], {
						newer: releases[index - 1]?.version,
						older: releases[index + 1]?.version,
					});
				}
				return renderPage(html, matchRoute(ctx.originalUrl ?? ctx.path) ?? "/");
			}
			return html;
		},
		generateBundle: {
			order: "post",
			handler(_, bundle) {
				const entry = bundle["index.html"];
				if (entry?.type !== "asset" || typeof entry.source !== "string") {
					throw new Error("官网缺少 index.html 模板");
				}
				const template = entry.source;
				for (const route of ROUTES) {
					const source = renderPage(template, route);
					if (route === "/") entry.source = source;
					else this.emitFile({ type: "asset", fileName: route.slice(1) + "/index.html", source });
				}
				releases.forEach((entry, index) => {
					this.emitFile({
						type: "asset",
						fileName: `download/${entry.version}/index.html`,
						source: renderVersionPage(template, entry, {
							newer: releases[index - 1]?.version,
							older: releases[index + 1]?.version,
						}),
					});
				});
				for (const [path, source] of files) {
					this.emitFile({ type: "asset", fileName: path.slice(1), source });
				}
			},
		},
	};
}

export default defineConfig({
	base: "/",
	plugins: [react(), discoveryPlugin()],
	build: { outDir: "dist", emptyOutDir: true },
	preview: { port: 4173 },
});
