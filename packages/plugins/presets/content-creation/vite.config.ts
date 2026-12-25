import tailwindcss from "@tailwindcss/vite";
import { centfoxPluginFederation } from "@centfox-org/plugin-vite";
import { defineConfig } from "vite";

export default defineConfig({
	// Plugin remotes are served from `centfox-plugin://<id>/dist/...`; absolute `/assets/...` URLs would
	// resolve against the host origin and 404. Relative base keeps emitted asset URLs next to the bundle.
	base: "./",
	plugins: [
		tailwindcss(),
		centfoxPluginFederation({
			name: "content_creation",
			entry: "./src/index.tsx",
			hostUi: true,
			// 设置页复用宿主的 SettingSection / Input / Button，与「更多选项」里其他插件页同一套外观。
			hostThemeUi: true,
		}),
	],
	esbuild: {
		jsx: "automatic",
		jsxImportSource: "react",
	},
});
