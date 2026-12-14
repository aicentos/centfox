import { confirmDialogAtom } from "@shared/store/atoms";
import { showToast } from "@shared/store/toast-atoms";
import { useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
	AICENTOS_KEYS_URL,
	AICENTOS_PARTITION,
	AICENTOS_PRESET_IDS,
	type AicentosImportRequest,
	isAicentosOrigin,
	maskKey,
	mergeImportedProviders,
	type PresetImportEntry,
	parseImportRequest,
	planImport,
} from "../services/import-protocol";
import { buildAicentosInjectScript, TAKE_PENDING_IMPORT_SCRIPT } from "../services/inject-script";

/** Electron <webview> 标签运行时方法的最小接口（仅声明本页用到的）。 */
export interface AicentosWebviewElement extends HTMLElement {
	canGoBack(): boolean;
	canGoForward(): boolean;
	goBack(): void;
	goForward(): void;
	reload(): void;
	loadURL(url: string): Promise<void>;
	getURL(): string;
	executeJavaScript(code: string): Promise<unknown>;
}

export interface AicentosPageModel {
	partition: string;
	webviewRef: RefObject<AicentosWebviewElement | null>;
	loading: boolean;
	failed: boolean;
	canBack: boolean;
	canForward: boolean;
	onBack: () => void;
	onForward: () => void;
	onReload: () => void;
	onOpenExternal: () => void;
	onRetry: () => void;
}

export function useAicentosPageModel(): AicentosPageModel {
	const { t } = useTranslation("aicentos");
	const navigate = useNavigate();
	const setConfirm = useSetAtom(confirmDialogAtom);
	const webviewRef = useRef<AicentosWebviewElement | null>(null);
	const readyRef = useRef(false);
	const importingRef = useRef(false);
	const [loading, setLoading] = useState(false);
	const [failed, setFailed] = useState(false);
	const [canBack, setCanBack] = useState(false);
	const [canForward, setCanForward] = useState(false);
	const [currentUrl, setCurrentUrl] = useState(AICENTOS_KEYS_URL);

	const inject = useCallback((): void => {
		const el = webviewRef.current;
		if (!el || !isAicentosOrigin(el.getURL())) return;
		const script = buildAicentosInjectScript({
			import: t("inject.import"),
			importing: t("inject.importing"),
			imported: t("inject.imported"),
			failed: t("inject.failed"),
		});
		void el.executeJavaScript(script).catch(() => undefined);
	}, [t]);

	const performImport = useCallback(
		async (request: AicentosImportRequest): Promise<void> => {
			if (importingRef.current) return;
			importingRef.current = true;
			try {
				const [config, presets] = await Promise.all([
					window.centfox.models.get(),
					window.centfox.models.listPresets(),
				]);
				const entries: PresetImportEntry[] = [];
				for (const presetId of AICENTOS_PRESET_IDS) {
					const preset = presets.providers.find((p) => p.id === presetId);
					if (!preset) throw new Error(`preset missing: ${presetId}`);
					// 填 key 即校验：拉不到模型一律不落盘（与设置页采纳预置同一口径）。
					const fetched = await window.centfox.models.refreshPresetModels(presetId, request.key, preset.baseUrl);
					if (fetched.error || fetched.models.length === 0) {
						showToast({
							variant: "error",
							title: t("import.failedTitle"),
							message: t("import.failedModels", { provider: preset.displayName }),
							durationMs: 8000,
						});
						return;
					}
					entries.push({
						id: presetId,
						displayName: preset.displayName,
						icon: preset.icon,
						api: preset.api,
						baseUrl: preset.baseUrl,
						models: fetched.models,
					});
				}
				await window.centfox.models.set(mergeImportedProviders(config, request.key, entries));
				const modelCount = entries.reduce((sum, entry) => sum + entry.models.length, 0);
				showToast({
					variant: "success",
					title: t("import.successTitle"),
					message: t("import.successMessage", { count: modelCount }),
					durationMs: 8000,
					action: {
						label: t("import.viewModels"),
						onClick: () => void navigate({ to: "/settings/$tab", params: { tab: "models" } }),
					},
				});
			} catch {
				showToast({
					variant: "error",
					title: t("import.failedTitle"),
					message: t("import.failedGeneric"),
					durationMs: 8000,
				});
			} finally {
				importingRef.current = false;
			}
		},
		[navigate, t],
	);

	const handleImportRequest = useCallback(
		async (request: AicentosImportRequest): Promise<void> => {
			let alreadyConfigured = false;
			try {
				const config = await window.centfox.models.get();
				alreadyConfigured = planImport(config).kind === "already-configured";
			} catch {
				// 读不到配置时按首次导入走，确认框仍然把关。
			}
			const name = request.name || t("import.unnamed");
			setConfirm({
				title: t("import.confirmTitle"),
				message: alreadyConfigured
					? t("import.confirmUpdateMessage", { name, key: maskKey(request.key) })
					: t("import.confirmMessage", { name, key: maskKey(request.key) }),
				confirmLabel: t("import.confirm"),
				onConfirm: () => {
					void performImport(request);
				},
			});
		},
		[performImport, setConfirm, t],
	);

	useEffect(() => {
		const el = webviewRef.current;
		if (!el) return;
		const syncNav = (): void => {
			setCanBack(el.canGoBack());
			setCanForward(el.canGoForward());
		};
		const onStart = (): void => {
			setLoading(true);
			setFailed(false);
		};
		const onStop = (): void => {
			setLoading(false);
			syncNav();
		};
		const onReady = (): void => {
			readyRef.current = true;
			if (el.getURL() === "about:blank") {
				void el.loadURL(AICENTOS_KEYS_URL).catch(() => setFailed(true));
			} else {
				inject();
			}
			syncNav();
		};
		const onNavigate = (event: Event): void => {
			const { url } = event as unknown as { url: string };
			if (url === "about:blank") return;
			setCurrentUrl(url);
			syncNav();
			inject();
		};
		const onInPage = (event: Event): void => {
			const ev = event as unknown as { url: string; isMainFrame: boolean };
			if (!ev.isMainFrame || ev.url === "about:blank") return;
			setCurrentUrl(ev.url);
			syncNav();
			inject();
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
	}, [inject]);

	// 轮询 guest 的待导入请求：取走即清，来源不是 aicentos.com 直接丢弃。
	useEffect(() => {
		const timer = window.setInterval(() => {
			const el = webviewRef.current;
			if (!el || !readyRef.current || !isAicentosOrigin(el.getURL())) return;
			void el
				.executeJavaScript(TAKE_PENDING_IMPORT_SCRIPT)
				.then((raw) => {
					if (!raw) return;
					if (!isAicentosOrigin(el.getURL())) return;
					const request = parseImportRequest(raw);
					if (request) void handleImportRequest(request);
				})
				.catch(() => undefined);
		}, 600);
		return () => window.clearInterval(timer);
	}, [handleImportRequest]);

	return {
		partition: AICENTOS_PARTITION,
		webviewRef,
		loading,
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
