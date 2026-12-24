import { definePlugin } from "@centfox-org/plugin-sdk";
import "./style.css";

/**
 * Lightweight entry: the preview component (and, behind it, the mermaid /
 * markdown chunks) loads only when a matching file is first previewed.
 */
export default definePlugin({
	activate(ctx) {
		ctx.ui.registerFilePreview({
			id: "data-viewer",
			label: "%plugin.name%",
			extensions: [
				"csv",
				"tsv",
				"psv",
				"ssv",
				"html",
				"htm",
				"xhtml",
				"md",
				"markdown",
				"mermaid",
				"mmd",
				"zip",
				"jar",
				"war",
				"ear",
				"apk",
				"ipa",
				"vsix",
				"nupkg",
				"whl",
				"crx",
				"epub",
				"ipynb",
			],
			mimeTypes: [
				"text/csv",
				"text/tab-separated-values",
				"text/html",
				"text/markdown",
				"application/zip",
				"application/java-archive",
				"application/vnd.android.package-archive",
				"application/epub+zip",
				"application/x-ipynb+json",
			],
			// Above the built-in text fallback so html/htm open rendered.
			priority: 10,
			capabilities: { tableRegion: true, selectionContext: true, download: true },
			loadComponent: () => import("./DataPreview"),
		});
	},
});
