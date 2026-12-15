import { definePlugin } from "@centfox-org/plugin-sdk";
import { MEDIA_EXTENSIONS } from "./formats";
import { setRegisterShortcutScope } from "./plugin-ui";
import "./style.css";

/** Lightweight entry; preview chunks load on first matching file. */
export default definePlugin({
	activate(ctx) {
		setRegisterShortcutScope((contribution) => ctx.ui.registerShortcutScope(contribution));
		ctx.ui.registerFilePreview({
			id: "media",
			extensions: MEDIA_EXTENSIONS,
			priority: 10,
			capabilities: {
				fullscreen: true,
				download: true,
				copy: true,
				externalOpen: true,
				zoom: true,
				thumbnail: true,
				timeRange: true,
				imageRegion: true,
			},
			loadComponent: () => import("./MediaPreview"),
		});
	},
	deactivate() {
		setRegisterShortcutScope(null);
	},
});
