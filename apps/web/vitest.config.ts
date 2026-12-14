import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// 状态层是纯逻辑（配对解析、转写归并、连接 supervisor），node 环境即可；
// 不挂 React 树。协议包走源码别名，与 vite.config.ts 一致。
export default defineConfig({
	resolve: {
		alias: {
			"@centfox/remote-control": fileURLToPath(new URL("../../packages/remote-control/src/index.ts", import.meta.url)),
			"@centfox/remote-desktop": fileURLToPath(new URL("../../packages/remote-desktop/src/index.ts", import.meta.url)),
		},
	},
	test: {
		environment: "node",
		include: ["test/**/*.test.ts"],
	},
});
