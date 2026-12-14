import { centfoxPluginFederation } from "@centfox-org/plugin-vite";
import { defineConfig } from "vite";

export default defineConfig({
	plugins: [
		centfoxPluginFederation({
			name: "centfox_actions",
			entry: "./src/index.ts",
		}),
	],
});
