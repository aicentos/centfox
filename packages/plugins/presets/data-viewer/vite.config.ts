import tailwindcss from "@tailwindcss/vite";
import { centfoxPluginFederation } from "@centfox-org/plugin-vite";
import { defineConfig } from "vite";

export default defineConfig({
	plugins: [
		tailwindcss(),
		centfoxPluginFederation({
			name: "data_viewer",
			entry: "./src/index.tsx",
			hostUi: true,
			hostThemeUi: true,
		}),
	],
	esbuild: {
		jsx: "automatic",
		jsxImportSource: "react",
	},
});
