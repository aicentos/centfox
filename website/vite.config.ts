import react from "@vitejs/plugin-react";
import { defineConfig, type Connect, type Plugin } from "vite";
import { renderPage, resources } from "./discovery";
import { ROUTES, type RoutePath } from "./src/app/pages";

function matchRoute(url: string): RoutePath | undefined {
	const path = url.split("?")[0].replace(/\/+$/, "") || "/";
	return ROUTES.find((route) => route === path);
}

function discoveryPlugin(): Plugin {
	const files = resources();
	const serve: Connect.NextHandleFunction = (req, res, next) => {
		const path = (req.url ?? "/").split("?")[0];
		const content = files.get(path);
		if (!content) return next();
		const type = path.endsWith(".xml") ? "application/xml" : path.endsWith(".md") ? "text/markdown" : "text/plain";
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
				if (route && route !== "/") req.url = route + "/index.html";
				next();
			});
		},
		transformIndexHtml(html, ctx) {
			// 开发时从原始请求定位页面，生产环境等入口资源带上哈希后再展开。
			if (ctx.server) return renderPage(html, matchRoute(ctx.originalUrl ?? ctx.path) ?? "/");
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
