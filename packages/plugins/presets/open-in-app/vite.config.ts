import tailwindcss from "@tailwindcss/vite";
import { centfoxPluginFederation } from "@centfox-org/plugin-vite";
import { defineConfig } from "vite";

export default defineConfig({
	plugins: [
		tailwindcss(),
		centfoxPluginFederation({
			name: "open_in_app",
			entry: "./src/index.tsx",
		}),
	],
	esbuild: {
		jsx: "automatic",
		jsxImportSource: "react",
	},
});
