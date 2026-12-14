import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

/**
 * 严格 CSP 只在生产构建注入：dev 时 Vite HMR 要连本地 ws，写进 meta 会把
 * 开发服务器一起拦掉。生产环境另有 public/_headers 在 Pages 层下发同一份
 * 策略（外加 meta 表达不了的 frame-ancestors），meta 是不依赖托管方的兜底。
 *
 * connect-src 只放自有 relay：invite 信箱走 https、控制通道走 wss
 * （含远程桌面的 viewer 信令，同域名同口径）。
 * 配对凭据存在 localStorage，CSP 是这页最重要的安全边界，不要放宽。
 *
 * 不写 media-src：远程桌面画面走 video.srcObject = MediaStream，
 * 不经 URL 加载，CSP 的 media-src/default-src 不约束它（Electron
 * Chromium 实测：本策略下 captureStream 挂 srcObject 正常播放、
 * 无 violation）。blob: 图片则会被 img-src 拦，预览一律用 data:。
 */
export const CSP_POLICY = [
	"default-src 'self'",
	"script-src 'self'",
	"style-src 'self'",
	"img-src 'self' data: https:",
	"font-src 'self'",
	"connect-src 'self' https://relay.centfox.aicentos.com wss://relay.centfox.aicentos.com https://relay.aicentos.com wss://relay.aicentos.com",
	"object-src 'none'",
	"base-uri 'none'",
	"form-action 'none'",
].join("; ");

function cspPlugin(): Plugin {
	return {
		name: "centfox-web-csp",
		transformIndexHtml(html, ctx) {
			if (ctx.server) return html;
			return html.replace(
				"<!-- csp-meta -->",
				`<meta http-equiv="Content-Security-Policy" content="${CSP_POLICY}" />`,
			);
		},
	};
}

export default defineConfig({
	base: "/",
	plugins: [react(), cspPlugin()],
	resolve: {
		alias: {
			// 协议包 exports 指向 dist/（gitignore）；源码直引免掉 CI 先构建一步，
			// 与根 tsconfig 的 path map 口径一致。
			"@centfox/remote-control": fileURLToPath(new URL("../../packages/remote-control/src/index.ts", import.meta.url)),
			"@centfox/remote-desktop": fileURLToPath(new URL("../../packages/remote-desktop/src/index.ts", import.meta.url)),
		},
	},
	build: { outDir: "dist", emptyOutDir: true },
	preview: { port: 4174 },
	server: { port: 5174 },
});
