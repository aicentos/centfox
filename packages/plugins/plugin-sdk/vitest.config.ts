import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
	resolve: {
		alias: {
			// manifest-schema 从 capability-sdk 包入口导入 schema；全新 checkout 没有 dist，
			// 测试直接对源码跑，与 capability-runtime 的 alias 口径一致。
			"@centfox-org/capability-sdk": fileURLToPath(
				new URL("../../capability-sdk/src/index.ts", import.meta.url),
			),
		},
	},
	test: { environment: "node", include: ["test/**/*.test.ts"] },
});
