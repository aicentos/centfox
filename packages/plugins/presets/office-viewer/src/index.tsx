import { definePlugin } from "@centfox-org/plugin-sdk";
import { OFFICE_EXTENSIONS } from "./office-formats";
import "./style.css";

/** Lightweight entry; format renderers load on first preview (loadComponent). */
export default definePlugin({
	activate(ctx) {
		ctx.ui.registerFilePreview({
			id: "office",
			extensions: OFFICE_EXTENSIONS,
			priority: 10,
			capabilities: {
				fullscreen: true,
				download: true,
				copy: true,
				externalOpen: true,
				search: true,
				tableRegion: true,
			},
			loadComponent: () => import("./OfficePreview"),
		});
	},
});
