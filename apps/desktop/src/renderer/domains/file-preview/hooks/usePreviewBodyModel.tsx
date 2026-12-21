import { pluginFilePreviewsAtom } from "@shared/store/atoms";
import type { FilePreviewItem, PreviewBodyViewProps } from "@centfox-org/theme-ui/file-preview";
import { getExtension } from "@centfox-org/theme-ui/file-preview/types";
import { useAtomValue } from "jotai";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useDeferredFilePreviewPluginsReady } from "../../plugins/runtime/plugin-file-preview-activation";
import { PluginI18nBoundary } from "../../plugins/runtime/plugin-i18n";
import { PluginFilePreview } from "../components/PluginFilePreview";
import { TextPreviewRenderer } from "../components/TextPreviewRenderer";
import { downloadItem, isPreviewSupported } from "../preview-utils";
import { recommendedPluginFor, resolvePreviewRenderer } from "../preview-registry";
import { invalidatePreviewSource, loadHostPreviewText } from "../services/preview-content-service";

type LoadState =
	| { status: "loading" }
	| { status: "error"; message: string }
	| { status: "unsupported" }
	| { status: "loaded"; content: string; extension: string };

export function usePreviewBodyModel(
	item: FilePreviewItem,
	refreshNonce = 0,
): PreviewBodyViewProps {
	const ext = useMemo(() => getExtension(item.name), [item.name]);
	const supported = isPreviewSupported(item.name);
	const canLoad = supported || Boolean(item.path);
	const { t, i18n } = useTranslation("chat");
	const deferredPreviewsReady = useDeferredFilePreviewPluginsReady();
	const pluginPreviews = useAtomValue(pluginFilePreviewsAtom);
	const pluginPreview = useMemo(() => {
		let preferred: string | undefined;
		try {
			preferred = localStorage.getItem(`centfox.preview.default.${ext}`) ?? undefined;
		} catch {
			preferred = undefined;
		}
		return resolvePreviewRenderer(pluginPreviews, item.name, item.mime, {
			preferredRendererId: preferred,
		}).selected;
	}, [pluginPreviews, ext, item.name, item.mime]);

	const [state, setState] = useState<LoadState>({ status: "loading" });
	const [watchTick, setWatchTick] = useState(0);
	const itemPath = item.path;
	const itemUrl = item.url;
	const itemKey = itemPath ?? itemUrl ?? item.name;
	const prevKeyRef = useRef<string | null>(null);

	// 手动刷新（refreshNonce 变化）先失效缓存再重读；插件预览靠 key 重挂载，
	// 但内容缓存是跨挂载的，不失效会把旧内容喂给新挂载的插件。
	const prevRefreshNonceRef = useRef(refreshNonce);
	useEffect(() => {
		if (prevRefreshNonceRef.current === refreshNonce) return;
		prevRefreshNonceRef.current = refreshNonce;
		invalidatePreviewSource({ path: itemPath, url: itemUrl });
	}, [refreshNonce, itemPath, itemUrl]);

	useEffect(() => {
		if (!deferredPreviewsReady || pluginPreview || !canLoad) return;
		const controller = new AbortController();
		const isNewItem = prevKeyRef.current !== itemKey;
		prevKeyRef.current = itemKey;
		if (isNewItem) setState({ status: "loading" });

		void loadHostPreviewText({
			source: { path: itemPath, url: itemUrl, size: item.size },
			extension: ext,
			declaredTextFormat: supported,
			signal: controller.signal,
		})
			.then((result) => {
				if (!controller.signal.aborted) setState(result);
			})
			.catch((err: Error) => {
				if (controller.signal.aborted || err.name === "AbortError") return;
				const message = err.message?.includes("too large")
					? t("fileEditor.errorPreviewTooLarge")
					: t("fileEditor.errorRead");
				setState({ status: "error", message });
			});

		return () => {
			// 真正取消底层 fetch/分段读，而不只是忽略结果。
			controller.abort();
		};
	}, [itemPath, itemUrl, item.size, ext, supported, canLoad, deferredPreviewsReady, pluginPreview, itemKey, watchTick, refreshNonce, t]);

	useEffect(() => {
		const path = itemPath;
		if (!deferredPreviewsReady || !path || pluginPreview || !canLoad) return;
		const slash = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
		const dir = slash > 0 ? path.slice(0, slash) : path;
		void window.centfox.fs.watchDir(dir);
		const unsub = window.centfox.fs.onDirChanged((changed) => {
			if (changed !== dir) return;
			// 文件变更：先失效内容缓存，watchTick 触发的重读才会读到新内容。
			invalidatePreviewSource({ path });
			setWatchTick((t) => t + 1);
		});
		return () => {
			unsub();
			void window.centfox.fs.unwatchDir(dir);
		};
	}, [itemPath, canLoad, deferredPreviewsReady, pluginPreview]);

	const recommended = recommendedPluginFor(item.name, item.mime);
	const labels = {
		unsupported: recommended
			? `${t("fileEditor.unsupported")} · ${t("fileEditor.previewPluginUnavailable")}`
			: t("fileEditor.unsupported"),
		download: t("fileEditor.download"),
	};
	if (!deferredPreviewsReady) {
		return {
			state: { status: "loading" },
			labels,
			onDownload: (it) => void downloadItem(it),
		};
	}

	if (pluginPreview) {
		return {
			state: {
				status: "plugin",
				content: (
					<PluginI18nBoundary pluginId={pluginPreview.pluginId}>
						<PluginFilePreview
							key={`${itemKey}-${refreshNonce}`}
							item={item}
							ext={ext}
							contribution={pluginPreview}
						/>
					</PluginI18nBoundary>
				),
			},
			labels,
			onDownload: (it) => void downloadItem(it),
		};
	}

	if (!canLoad || state.status === "unsupported") {
		return {
			state: { status: "unsupported", item },
			labels,
			onDownload: (it) => void downloadItem(it),
		};
	}

	if (state.status === "loading") {
		return { state: { status: "loading" }, labels, onDownload: (it) => void downloadItem(it) };
	}

	if (state.status === "error") {
		return {
			state: { status: "error", message: state.message },
			labels,
			onDownload: (it) => void downloadItem(it),
		};
	}

	// 完整发布说明以 Blob 打开并声明为 text/markdown：内嵌配图很容易把正文撑过
	// 大文档阈值，但它本来就是打开来阅读的渲染稿，不能退回源码视图。
	const content = (
		<TextPreviewRenderer
			content={state.content}
			extension={state.extension}
			sourcePath={item.path ?? item.url}
			renderLargeDocuments={item.mime === "text/markdown"}
		/>
	);

	return {
		state: { status: "content", content },
		labels,
		onDownload: (it) => void downloadItem(it),
	};
}

