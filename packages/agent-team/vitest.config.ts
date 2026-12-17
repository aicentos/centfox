import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
	resolve: {
		alias: {
			"@centfox/runtime-swarm": fileURLToPath(new URL("../runtime-swarm/src/index.ts", import.meta.url)),
		},
	},
	test: { environment: "node" },
});
