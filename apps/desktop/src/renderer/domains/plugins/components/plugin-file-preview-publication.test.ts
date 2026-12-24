import { describe, expect, it } from "vitest";
import type { LoadedPlugin } from "../runtime/plugin-loader";
import { collectFilePreviews } from "./plugin-file-preview-publication";

function pluginWith(filePreviews: LoadedPlugin["filePreviews"]): LoadedPlugin {
	return { id: "media-viewer", filePreviews } as LoadedPlugin;
}

describe("collectFilePreviews", () => {
	it("passes lazy loadComponent contributions through whole (html/png blank-preview regression)", () => {
		const loadComponent = async () => ({ default: () => null });
		const thumbnail = async () => null;
		const toolbarActions = [{ id: "act", label: "Act", onInvoke: () => {} }];
		const [preview] = collectFilePreviews([
			pluginWith([
				{
					id: "media",
					label: "%plugin.name%",
					extensions: ["png", "html"],
					mimeTypes: ["image/png", "text/html"],
					priority: 10,
					capabilities: { fullscreen: true, download: true, thumbnail: true },
					toolbarActions,
					loadComponent,
					thumbnail,
					viewState: true,
					selection: true,
				},
			]),
		]);

		expect(preview).toMatchObject({
			pluginId: "media-viewer",
			id: "media",
			label: "%plugin.name%",
			extensions: ["png", "html"],
			mimeTypes: ["image/png", "text/html"],
			priority: 10,
			capabilities: { fullscreen: true, download: true, thumbnail: true },
			viewState: true,
			selection: true,
		});
		expect(preview.loadComponent).toBe(loadComponent);
		expect(preview.thumbnail).toBe(thumbnail);
		expect(preview.toolbarActions).toBe(toolbarActions);
	});

	it("keeps eager component contributions and owning plugin id", () => {
		const component = () => null;
		const previews = collectFilePreviews([
			pluginWith([{ extensions: ["svg"], component }]),
			{ id: "other", filePreviews: [] } as unknown as LoadedPlugin,
		]);
		expect(previews).toHaveLength(1);
		expect(previews[0].pluginId).toBe("media-viewer");
		expect(previews[0].component).toBe(component);
	});
});
