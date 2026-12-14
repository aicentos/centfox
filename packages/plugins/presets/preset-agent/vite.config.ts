import { centfoxPluginFederation } from "@centfox-org/plugin-vite";
import { defineConfig } from "vite";

export default defineConfig({
	plugins: [
		centfoxPluginFederation({
			name: "preset_agent",
			entry: "./src/index.tsx",
		}),
	],
	esbuild: {
		jsx: "automatic",
		jsxImportSource: "react",
	},
});
