import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { CANVAS_PARTITION, CANVAS_URL } from "../services/canvas-site";

/** Electron <webview> 标签运行时方法的最小接口（仅声明本页用到的）。 */
export interface CanvasWebviewElement extends HTMLElement {
	canGoBack(): boolean;
	canGoForward(): boolean;
	goBack(): void;
	goForward(): void;
	reload(): void;
	loadURL(url: string): Promise<void>;
	getURL(): string;
}

export interface CanvasPageModel {
	partition: string;
	webviewRef: RefObject<CanvasWebviewElement | null>;
	loading: boolean;
	/** 首次加载完成前展示骨架占位，避免白屏；保活切回时已加载过，不再出现。 */
	showSkeleton: boolean;
	failed: boolean;
	canBack: boolean;
	canForward: boolean;
	onBack: () => void;
	onForward: () => void;
	onReload: () => void;
	onOpenExternal: () => void;
	onRetry: () => void;
}

/**
 * CentCanvas 内嵌页模型：只负责 webview 导航/加载状态，不注入脚本、不碰 Key。
 * 画布渠道配置存站点自己的 IndexedDB，宿主无法（也不应）代填；
 * 工具栏文案引导用户在画布里选 Aicentos 预置渠道填 Key。
 */
export function useCanvasPageModel(): CanvasPageModel {
	const webviewRef = useRef<CanvasWebviewElement | null>(null);
	const [loading, setLoading] = useState(false);
	const [hasLoaded, setHasLoaded] = useState(false);
	const [failed, setFailed] = useState(false);
	const [canBack, setCanBack] = useState(false);
	const [canForward, setCanForward] = useState(false);
	const [currentUrl, setCurrentUrl] = useState(CANVAS_URL);

	const syncNav = useCallback((): void => {
		const el = webviewRef.current;
		if (!el) return;
		setCanBack(el.canGoBack());
		setCanForward(el.canGoForward());
	}, []);

	useEffect(() => {
		const el = webviewRef.current;
		if (!el) return;
		const onStart = (): void => {
			setLoading(true);
			setFailed(false);
		};
		const onStop = (): void => {
			setLoading(false);
			if (el.getURL() !== "about:blank") setHasLoaded(true);
			syncNav();
		};
		const onReady = (): void => {
			if (el.getURL() === "about:blank") {
				void el.loadURL(CANVAS_URL).catch(() => setFailed(true));
			}
			syncNav();
		};
		const onNavigate = (event: Event): void => {
			const { url } = event as unknown as { url: string };
			if (url === "about:blank") return;
			setCurrentUrl(url);
			syncNav();
		};
		const onInPage = (event: Event): void => {
			const ev = event as unknown as { url: string; isMainFrame: boolean };
			if (!ev.isMainFrame || ev.url === "about:blank") return;
			setCurrentUrl(ev.url);
			syncNav();
		};
		const onFail = (event: Event): void => {
			const ev = event as unknown as { errorCode: number; isMainFrame: boolean };
			if (ev.isMainFrame && ev.errorCode !== -3) {
				setLoading(false);
				setFailed(true);
			}
		};
		el.addEventListener("did-start-loading", onStart);
		el.addEventListener("did-stop-loading", onStop);
		el.addEventListener("dom-ready", onReady);
		el.addEventListener("did-navigate", onNavigate);
		el.addEventListener("did-navigate-in-page", onInPage);
		el.addEventListener("did-fail-load", onFail);
		return () => {
			el.removeEventListener("did-start-loading", onStart);
			el.removeEventListener("did-stop-loading", onStop);
			el.removeEventListener("dom-ready", onReady);
			el.removeEventListener("did-navigate", onNavigate);
			el.removeEventListener("did-navigate-in-page", onInPage);
			el.removeEventListener("did-fail-load", onFail);
		};
	}, [syncNav]);

	return {
		partition: CANVAS_PARTITION,
		webviewRef,
		loading,
		showSkeleton: !hasLoaded && !failed,
		failed,
		canBack,
		canForward,
		onBack: () => webviewRef.current?.goBack(),
		onForward: () => webviewRef.current?.goForward(),
		onReload: () => webviewRef.current?.reload(),
		onOpenExternal: () => {
			void window.centfox.auth.openExternal(currentUrl);
		},
		onRetry: () => {
			setFailed(false);
			webviewRef.current?.reload();
		},
	};
}
