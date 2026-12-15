import type { PluginPreviewFile } from "@centfox-org/plugin-sdk";
import type { FilePreviewItem } from "@centfox-org/theme-ui/file-preview";
import { useMemo } from "react";
import { mimeForExtension } from "../preview-registry";
import {
	invalidatePreviewSource,
	PLUGIN_PREVIEW_MAX_BYTES,
	type PreviewReadOptions,
	previewMediaUrl,
	readPreviewBytes,
	readPreviewText,
} from "../services/preview-content-service";

export type { PreviewReadOptions };

/**
 * 宿主侧对 PluginPreviewFile 的结构兼容扩展：readText/readBytes 可选接受
 * { signal, maxBytes, offset, limit }（分段读/取消/内存上限）。旧插件不传
 * options 时行为不变（整文件读，默认上限 PLUGIN_PREVIEW_MAX_BYTES）；
 * 该类型可直接赋给 SDK 的 PluginPreviewFile。
 * 待 SDK 同步：plugin-sdk 应新增 PluginPreviewReadOptions 并把
 * readText(options?) / readBytes(options?) 写进 PluginPreviewFile，
 * 插件作者才能在类型层面发现分段/取消能力（运行时已支持）。
 */
export interface HostPluginPreviewFile extends Omit<PluginPreviewFile, "readText" | "readBytes"> {
	readText(options?: PreviewReadOptions): Promise<string>;
	readBytes(options?: PreviewReadOptions): Promise<ArrayBuffer>;
}

export function usePluginFilePreviewModel(item: FilePreviewItem, ext: string): { file: HostPluginPreviewFile } {
	const file = useMemo<HostPluginPreviewFile>(() => {
		const source = { path: item.path, url: item.url, size: item.size };
		const withDefaultCap = (options?: PreviewReadOptions): PreviewReadOptions => ({
			...options,
			maxBytes: options?.maxBytes ?? PLUGIN_PREVIEW_MAX_BYTES,
		});

		return {
			path: item.path ?? null,
			name: item.name,
			extension: ext,
			mime: item.mime ?? mimeForExtension(ext),
			size: item.size ?? 0,
			readText: (options) => readPreviewText(source, withDefaultCap(options)),
			readBytes: (options) => readPreviewBytes(source, withDefaultCap(options)),
			getUrl: (options) => {
				if (item.url) return item.url;
				if (!item.path) return "";
				return previewMediaUrl(item.path, options?.mediaKind);
			},
			watch: (listener) => {
				const path = item.path;
				if (!path) return { dispose() {} };
				const slash = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
				const dir = slash > 0 ? path.slice(0, slash) : path;
				void window.centfox.fs.watchDir(dir);
				const unsub = window.centfox.fs.onDirChanged((changed) => {
					if (changed !== dir) return;
					// 先失效内容缓存，插件收到通知后重读才会拿到新内容。
					invalidatePreviewSource({ path });
					listener();
				});
				return {
					dispose() {
						unsub();
						void window.centfox.fs.unwatchDir(dir);
					},
				};
			},
			getAudioMetadata: async () => {
				if (!item.path) return null;
				return await window.centfox.media.getAudioMetadata(item.path);
			},
		};
	}, [item, ext]);

	return { file };
}
