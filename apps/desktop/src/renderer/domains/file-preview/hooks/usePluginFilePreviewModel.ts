import type { PluginPreviewFile } from "@centfox-org/plugin-sdk";
import { mimeForExtension } from "../preview-registry";
import type { FilePreviewItem } from "@centfox-org/theme-ui/file-preview";
import { useMemo } from "react";

function base64ToArrayBuffer(base64: string): ArrayBuffer {
	const binary = atob(base64);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
	return bytes.buffer;
}

function base64ToText(base64: string): string {
	return new TextDecoder().decode(new Uint8Array(base64ToArrayBuffer(base64)));
}

export function usePluginFilePreviewModel(
	item: FilePreviewItem,
	ext: string,
): { file: PluginPreviewFile } {
	const file = useMemo<PluginPreviewFile>(() => {
		const readRaw = async (): Promise<{ content: string; encoding: "utf8" | "base64" }> => {
			if (item.path) return await window.centfox.fs.readFile(item.path);
			if (item.url) {
				const res = await fetch(item.url);
				if (!res.ok) throw new Error(`HTTP ${res.status}`);
				const buf = await res.arrayBuffer();
				let binary = "";
				const bytes = new Uint8Array(buf);
				const chunk = 0x8000;
				for (let i = 0; i < bytes.length; i += chunk) {
					binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
				}
				return { content: btoa(binary), encoding: "base64" };
			}
			throw new Error("无可用数据源");
		};

		return {
			path: item.path ?? null,
			name: item.name,
			extension: ext,
			mime: item.mime ?? mimeForExtension(ext),
			size: item.size ?? 0,
			readText: async () => {
				const { content, encoding } = await readRaw();
				return encoding === "utf8" ? content : base64ToText(content);
			},
			readBytes: async () => {
				const { content, encoding } = await readRaw();
				if (encoding === "base64") return base64ToArrayBuffer(content);
				return new TextEncoder().encode(content).buffer;
			},
			getUrl: (options) => {
				if (item.url) return item.url;
				if (!item.path) return "";
				const params = new URLSearchParams({ path: item.path });
				if (options?.mediaKind) params.set("kind", options.mediaKind);
				return `centfox-media://local/stream?${params.toString()}`;
			},
			watch: (listener) => {
				const path = item.path;
				if (!path) return { dispose() {} };
				const slash = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
				const dir = slash > 0 ? path.slice(0, slash) : path;
				void window.centfox.fs.watchDir(dir);
				const unsub = window.centfox.fs.onDirChanged((changed) => {
					if (changed === dir) listener();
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
