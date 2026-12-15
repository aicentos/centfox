import { definePlugin } from "@centfox-org/plugin-sdk";
import "./style.css";

/** Lightweight entry; the preview loads on first .svg file (loadComponent). */
export default definePlugin({
	activate(ctx) {
		ctx.ui.registerFilePreview({
			id: "svg",
			extensions: ["svg"],
			priority: 10,
			capabilities: {
				fullscreen: true,
				download: true,
				copy: true,
				externalOpen: true,
				zoom: true,
				imageRegion: true,
				selectionContext: true,
			},
			loadComponent: () => import("./SvgPreview"),
		});
	},
});
