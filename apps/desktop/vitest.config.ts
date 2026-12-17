import { resolve } from "node:path";
import { coverageConfigDefaults, defineConfig } from "vitest/config";

const codingAgentSrc = resolve(__dirname, "../../packages/coding-agent/src");

export default defineConfig({
	// Keep the package-local `src/**/*.test.*` include stable regardless of
	// whether Vitest is launched from this package or the monorepo root.
	root: __dirname,
	// 转译期固定 automatic JSX 运行时：Vite 读 tsconfig 时跳过 node_modules 里的文件，
	// 依赖包（如 @centfox-org/ui）的 tsconfig 读不到就回退成 classic JSX，渲染测试会报
	// `React is not defined`。这里显式声明，和包内 tsconfig 的 react-jsx 一致。
	esbuild: { jsx: "automatic" },
	resolve: {
		alias: [
			{ find: /^@centfox\/agent-team$/, replacement: resolve(__dirname, "../../packages/agent-team/src/index.ts") },
			{ find: /^@centfox\/runtime-swarm$/, replacement: resolve(__dirname, "../../packages/runtime-swarm/src/index.ts") },
			{ find: "@centfox/runtime-telemetry/langfuse", replacement: resolve(__dirname, "../../packages/runtime-telemetry/src/langfuse.ts") },
			{ find: "@centfox/runtime-telemetry", replacement: resolve(__dirname, "../../packages/runtime-telemetry/src/index.ts") },
			{
				find: "@centfox/runtime-core/configuration",
				replacement: resolve(__dirname, "../../packages/runtime-core/src/configuration/index.ts"),
			},
			{
				find: "@centfox/runtime-core/observation",
				replacement: resolve(__dirname, "../../packages/runtime-core/src/observation/index.ts"),
			},
			{
				find: "@centfox/runtime-node/conversation/legacy",
				replacement: resolve(__dirname, "../../packages/runtime-node/src/conversation/legacy.ts"),
			},
			{ find: "@", replacement: resolve(__dirname, "./src") },
			{ find: "@shared", replacement: resolve(__dirname, "./src/renderer/shared") },
			{ find: "@domains", replacement: resolve(__dirname, "./src/renderer/domains") },
			{ find: "@cloud", replacement: resolve(__dirname, "./src/renderer/cloud") },
			{
				find: "@centfox-org/plugin-sdk/manifest",
				replacement: resolve(__dirname, "../../packages/plugins/plugin-sdk/src/manifest.ts"),
			},
			{
				find: "@centfox/ai/reasoning-presets",
				replacement: resolve(__dirname, "../../packages/ai/src/reasoning-presets.ts"),
			},
			{ find: "@centfox/ai/testing", replacement: resolve(__dirname, "../../packages/ai/src/testing/index.ts") },
			{ find: "@centfox/ai/protocol", replacement: resolve(__dirname, "../../packages/ai/src/protocol/index.ts") },
			{ find: "@centfox/ai/proxy", replacement: resolve(__dirname, "../../packages/ai/src/utils/proxy-config.ts") },
			{ find: "@centfox/ai", replacement: resolve(__dirname, "../../packages/ai/src/index.ts") },
			{ find: "@centfox/agent-core", replacement: resolve(__dirname, "../../packages/agent/src/index.ts") },
			{
				find: "@centfox/coding-agent/host",
				replacement: resolve(__dirname, "../../packages/coding-agent/src/host/tool-environment/node/index.ts"),
			},
			{
				find: "@centfox/coding-agent/codemode",
				replacement: resolve(__dirname, "../../packages/coding-agent/src/public-api/codemode.ts"),
			},
			{
				find: "@centfox/coding-agent/composition",
				replacement: resolve(__dirname, "../../packages/coding-agent/src/composition/index.ts"),
			},
			{
				find: "@centfox/coding-agent/model-context",
				replacement: resolve(__dirname, "../../packages/coding-agent/src/public-api/model-context.ts"),
			},
			{
				find: "@centfox/coding-agent/session-extensions",
				replacement: resolve(__dirname, "../../packages/coding-agent/src/public-api/session-extensions.ts"),
			},
			{
				find: "@centfox/coding-agent/function-extensions",
				replacement: resolve(__dirname, "../../packages/coding-agent/src/public-api/function-extensions.ts"),
			},
			{
				find: "@centfox/coding-agent/plugin-runtime",
				replacement: resolve(__dirname, "../../packages/coding-agent/src/public-api/plugin-runtime.ts"),
			},
			{
				find: "@centfox/coding-agent/bootstrap",
				replacement: resolve(__dirname, "../../packages/coding-agent/src/public-api/bootstrap.ts"),
			},
			{ find: "@centfox/coding-agent/config", replacement: resolve(__dirname, "../../packages/coding-agent/src/config.ts") },
			{
				find: "@centfox/coding-agent/extensions",
				replacement: resolve(__dirname, "../../packages/coding-agent/src/public-api/extensions.ts"),
			},
			{
				find: "@centfox/coding-agent/host-services",
				replacement: resolve(__dirname, "../../packages/coding-agent/src/public-api/host-services.ts"),
			},
			{
				find: "@centfox/coding-agent/hooks",
				replacement: resolve(__dirname, "../../packages/coding-agent/src/public-api/hooks.ts"),
			},
			{
				find: "@centfox/coding-agent/historical-sessions",
				replacement: resolve(__dirname, "../../packages/coding-agent/src/public-api/historical-sessions.ts"),
			},
			{
				find: "@centfox/coding-agent/profile",
				replacement: resolve(__dirname, "../../packages/coding-agent/src/public-api/profile.ts"),
			},
			{
				find: "@centfox/coding-agent/cli-guidance",
				replacement: resolve(__dirname, "../../packages/coding-agent/src/public-api/cli-guidance.ts"),
			},
			{
				find: "@centfox/coding-agent/resources",
				replacement: resolve(__dirname, "../../packages/coding-agent/src/public-api/resources.ts"),
			},
			{
				find: "@centfox/coding-agent/rpc",
				replacement: resolve(__dirname, "../../packages/coding-agent/src/public-api/rpc.ts"),
			},
			{
				find: "@centfox/coding-agent/runtime",
				replacement: resolve(__dirname, "../../packages/coding-agent/src/public-api/runtime.ts"),
			},
			{
				find: "@centfox/coding-agent/settings",
				replacement: resolve(__dirname, "../../packages/coding-agent/src/public-api/settings.ts"),
			},
			{ find: /^@centfox\/coding-agent\/(.+)\.js$/, replacement: `${codingAgentSrc}/$1.ts` },
			{ find: "@centfox/coding-agent", replacement: resolve(__dirname, "../../packages/coding-agent/src/index.ts") },
			{
				find: "@centfox/runtime-core/kernel",
				replacement: resolve(__dirname, "../../packages/runtime-core/src/kernel/index.ts"),
			},
			{
				find: "@centfox/runtime-core/conversation",
				replacement: resolve(__dirname, "../../packages/runtime-core/src/conversation/index.ts"),
			},
			{
				find: "@centfox/runtime-core/failures",
				replacement: resolve(__dirname, "../../packages/runtime-core/src/failures.ts"),
			},
			{
				find: "@centfox/runtime-core/sandbox",
				replacement: resolve(__dirname, "../../packages/runtime-core/src/sandbox/index.ts"),
			},
			{
				find: "@centfox/runtime-core/session-extensions",
				replacement: resolve(__dirname, "../../packages/runtime-core/src/session-extensions/index.ts"),
			},
			{ find: "@centfox/runtime-core", replacement: resolve(__dirname, "../../packages/runtime-core/src/index.ts") },
			{ find: "@centfox/runtime-desktop", replacement: resolve(__dirname, "../../packages/runtime-desktop/src/index.ts") },
			{ find: "@centfox/runtime-mcp/auth", replacement: resolve(__dirname, "../../packages/runtime-mcp/src/auth/index.ts") },
			{
				find: "@centfox/runtime-mcp/browser",
				replacement: resolve(__dirname, "../../packages/runtime-mcp/src/browser/index.ts"),
			},
			{ find: "@centfox/runtime-mcp/client", replacement: resolve(__dirname, "../../packages/runtime-mcp/src/client/index.ts") },
			{ find: "@centfox/runtime-mcp/config", replacement: resolve(__dirname, "../../packages/runtime-mcp/src/config/index.ts") },
			{
				find: "@centfox/runtime-mcp/protocol",
				replacement: resolve(__dirname, "../../packages/runtime-mcp/src/protocol/index.ts"),
			},
			{ find: "@centfox/runtime-mcp", replacement: resolve(__dirname, "../../packages/runtime-mcp/src/index.ts") },
			{
				find: "@centfox/runtime-knowledge",
				replacement: resolve(__dirname, "../../packages/runtime-knowledge/src/index.ts"),
			},
			{
				find: "@centfox/runtime-storage/conversation",
				replacement: resolve(__dirname, "../../packages/runtime-storage/src/conversation/index.ts"),
			},
			{
				find: "@centfox/runtime-node/conversation",
				replacement: resolve(__dirname, "../../packages/runtime-node/src/conversation/index.ts"),
			},
			{
				find: "@centfox/runtime-node/host",
				replacement: resolve(__dirname, "../../packages/runtime-node/src/host/index.ts"),
			},
			{
				find: "@centfox/runtime-node/sandbox",
				replacement: resolve(__dirname, "../../packages/runtime-node/src/sandbox/index.ts"),
			},
			{
				find: "@centfox/runtime-node/working-copy",
				replacement: resolve(__dirname, "../../packages/runtime-node/src/working-copy/index.ts"),
			},
			{
				find: "@centfox/runtime-node/coding",
				replacement: resolve(__dirname, "../../packages/runtime-node/src/coding/index.ts"),
			},
			{
				find: "@centfox/runtime-node/mcp",
				replacement: resolve(__dirname, "../../packages/runtime-node/src/mcp/index.ts"),
			},
			{
				find: "@centfox/runtime-subagents",
				replacement: resolve(__dirname, "../../packages/runtime-subagents/src/index.ts"),
			},
			{
				find: "@centfox/remote-control",
				replacement: resolve(__dirname, "../../packages/remote-control/src/index.ts"),
			},
			{
				find: "@centfox/runtime-tools/coding",
				replacement: resolve(__dirname, "../../packages/runtime-tools/src/coding/index.ts"),
			},
			{
				find: "@centfox/runtime-tools",
				replacement: resolve(__dirname, "../../packages/runtime-tools/src/index.ts"),
			},
		],
	},
	// bun 把依赖装在 node_modules/.bun/<pkg>@<ver>/node_modules/<pkg> 下。Vite 默认只允许
	// 工作区内的文件，带 `?url` 的 SVG（@lobehub/icons-static-svg）会报 Denied ID，
	// 整个 suite 在收集阶段就挂。放行 .bun 目录，让这类静态资源能正常转成 URL。
	server: {
		fs: {
			// 仓库根：覆盖 packages/* 与 node_modules/.bun 两处的 `?url` 静态资源。
			allow: [resolve(__dirname, "../..")],
		},
	},
	test: {
		environment: "node",
		// Git Bash loopback tests launch real processes. Keep hosted Windows runners
		// below their resource ceiling so unrelated files do not time out together;
		// local development retains the faster limit.
		maxWorkers: process.platform === "win32" ? (process.env.CI ? 2 : 8) : undefined,
		// .tsx 用于 renderer 组件测试；这类文件各自用 `@vitest-environment jsdom` docblock
		// 声明 DOM 环境，其余测试继续跑在 node 环境里。
		include: ["src/**/*.test.{ts,tsx}", "scripts/**/*.test.ts"],
		setupFiles: ["src/test/setup.ts"],
		// 同一个包不能有同版本多实体副本（两份 React 各自初始化 hook dispatcher，挂载浮层就报
		// Invalid hook call）。那类问题由 `scripts/quality/check-single-package-instances.mjs`
		// 机械拦住（`bun run check:guards` 里跑），这里不再用 alias / inline 去掩盖。
		// Opt-in via `bun run test:coverage` only; default `test` is unchanged.
		// Full src denominator is intentional — low totals reflect thin unit coverage,
		// not a trimmed include list. UI still relies on verify:ui:*, not V8.
		coverage: {
			provider: "v8",
			reporter: ["text", "html", "lcov"],
			reportsDirectory: "./coverage",
			reportOnFailure: true,
			// Honest full-src denominator; low totals reflect thin unit coverage.
			include: ["src/**/*.{ts,tsx}"],
			exclude: [...coverageConfigDefaults.exclude],
		},
	},
});
