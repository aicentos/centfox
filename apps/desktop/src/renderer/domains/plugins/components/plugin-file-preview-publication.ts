import type { RegisteredFilePreview } from "@shared/store/atoms";
import type { LoadedPlugin } from "../runtime/plugin-loader";

/**
 * Publish plugin file-preview contributions into the host registry.
 * The whole contribution must pass through: preinstalled viewers
 * (media/office/data/svg) register only a lazy `loadComponent` with
 * id/label/mimeTypes/priority/capabilities, so picking fields here
 * (extensions/component) silently drops the loader and every such
 * preview renders blank.
 */
export function collectFilePreviews(plugins: readonly LoadedPlugin[]): RegisteredFilePreview[] {
	return plugins.flatMap((plugin) =>
		plugin.filePreviews.map((preview) => ({
			...preview,
			pluginId: plugin.id,
		})),
	);
}
