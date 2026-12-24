import { showToast } from "@shared/store/toast-atoms";
import { useNavigate } from "@tanstack/react-router";
import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
	AICENTOS_PARTITION,
	AICENTOS_TOKEN_URL,
	type AicentosImportRequest,
	type AicentosPresetId,
	collectImportOutcome,
	isAicentosOrigin,
	maskKey,
	mergeImportedProviders,
	type PresetImportAttempt,
	type ProtocolSelection,
	parseImportRequest,
	presetFailureErrorKey,
	presetFailureTechnicalDetail,
	redactTechnicalDetail,
	selectPresetIds,
} from "../services/import-protocol";
import {
	buildAicentosInjectScript,
	buildSetScanPausedScript,
	TAKE_PENDING_IMPORT_SCRIPT,
} from "../services/inject-script";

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
	/** 待确认的导入请求（确认框打开时非空），含脱敏 key 与协议选择。 */
	pendingImport: {
		name: string;
		maskedKey: string;
		selection: ProtocolSelection;
	} | null;
	onToggleProtocol: (protocol: keyof ProtocolSelection, checked: boolean) => void;
	onConfirmImport: () => void;
	onCancelImport: () => void;
}

/**
 * active=false 表示保活隐藏中：暂停宿主轮询与 guest 注入扫描，
 * 切回时恢复并补注入一轮；webview 本身不销毁、不重载。
 */
export function useAicentosPageModel(active = true): AicentosPageModel {
	const { t } = useTranslation("aicentos");
	const navigate = useNavigate();
	const webviewRef = useRef<AicentosWebviewElement | null>(null);
	const readyRef = useRef(false);
	const importingRef = useRef(false);
	const [loading, setLoading] = useState(false);
	const [hasLoaded, setHasLoaded] = useState(false);
	const [failed, setFailed] = useState(false);
	const [canBack, setCanBack] = useState(false);
	const [canForward, setCanForward] = useState(false);
	const [currentUrl, setCurrentUrl] = useState(AICENTOS_TOKEN_URL);
	const [pending, setPending] = useState<{ request: AicentosImportRequest; selection: ProtocolSelection } | null>(
		null,
	);

	const inject = useCallback((): void => {
		const el = webviewRef.current;
		if (!el || !isAicentosOrigin(el.getURL())) return;
		const script = buildAicentosInjectScript({
			import: t("inject.import"),
			importing: t("inject.importing"),
			imported: t("inject.imported"),
			failed: t("inject.failed"),
		});
		// 注入后同步暂停状态：guest 整页导航后暂停标志丢失，隐藏中导航回来也不能后台扫。
		void el
			.executeJavaScript(script)
			.then(() => el.executeJavaScript(buildSetScanPausedScript(!active)))
			.catch(() => undefined);
	}, [active, t]);

	const performImport = useCallback(
		async (request: AicentosImportRequest, presetIds: readonly AicentosPresetId[]): Promise<void> => {
			if (importingRef.current) return;
			importingRef.current = true;
			try {
				const [config, presets] = await Promise.all([
					window.centfox.models.get(),
					window.centfox.models.listPresets(),
				]);
				// 双预置同一把 key 两种协议，分组决定哪边有模型：两个都试，
				// 至少一个拉到模型就保存成功的，失败的明示跳过；都失败才不落盘。
				const attempts: PresetImportAttempt[] = [];
				for (const presetId of presetIds) {
					const preset = presets.providers.find((p) => p.id === presetId);
					if (!preset) {
						attempts.push({
							id: presetId,
							displayName: presetId,
							icon: "",
							api: "",
							baseUrl: "",
							fetched: { models: [], error: { code: "unknown-provider", params: { provider: presetId } } },
						});
						continue;
					}
					let fetched: PresetImportAttempt["fetched"];
					try {
						fetched = await window.centfox.models.refreshPresetModels(presetId, request.key, preset.baseUrl);
					} catch (err) {
						fetched = {
							models: [],
							error: { code: "network", detail: err instanceof Error ? err.message : String(err) },
						};
					}
					attempts.push({
						id: presetId,
						displayName: preset.displayName,
						icon: preset.icon,
						api: preset.api,
						baseUrl: preset.baseUrl,
						fetched,
					});
				}
				const { entries, failures } = collectImportOutcome(attempts);
				if (entries.length === 0) {
					const reasons = failures
						.map((failure) => `${failure.displayName}：${t(presetFailureErrorKey(failure))}`)
						.join("；");
					const detail = failures.map(presetFailureTechnicalDetail).join("；");
					showToast({
						variant: "error",
						title: t("import.failedTitle"),
						message: `${t("import.failedModels", { detail: reasons })} ${t("import.technicalDetail", { detail })}`,
						durationMs: 8000,
					});
					return;
				}
				const merged = mergeImportedProviders(config, request.key, entries, {
					name: request.name,
					tokenId: request.tokenId,
				});
				await window.centfox.models.set(merged.config);
				const modelCount = entries.reduce((sum, entry) => sum + entry.models.length, 0);
				const providers = merged.created.map((entry) => entry.displayName).join("、");
				showToast({
					variant: "success",
					title: t("import.successTitle"),
					message:
						failures.length === 0
							? t("import.successMessage", { providers, count: modelCount })
							: t("import.successPartialMessage", {
									providers,
									count: modelCount,
									skipped: failures
										.map((failure) => `${failure.displayName}（${t(presetFailureErrorKey(failure))}）`)
										.join("、"),
								}),
					durationMs: 8000,
					action: {
						label: t("import.viewModels"),
						onClick: () => void navigate({ to: "/settings/$tab", params: { tab: "models" } }),
					},
				});
			} catch (err) {
				const detail = redactTechnicalDetail(err instanceof Error ? err.message : String(err));
				showToast({
					variant: "error",
					title: t("import.failedTitle"),
					message: detail
						? `${t("import.failedGeneric")} ${t("import.technicalDetail", { detail })}`
						: t("import.failedGeneric"),
					durationMs: 8000,
				});
			} finally {
				importingRef.current = false;
			}
		},
		[navigate, t],
	);

	// 确认框不可跳过：先让用户选协议（默认两种都选），确认后才拉模型、新增配置。
	const handleImportRequest = useCallback((request: AicentosImportRequest): void => {
		setPending({ request, selection: { claude: true, openai: true } });
	}, []);

	const onToggleProtocol = useCallback((protocol: keyof ProtocolSelection, checked: boolean): void => {
		setPending((prev) => (prev ? { ...prev, selection: { ...prev.selection, [protocol]: checked } } : prev));
	}, []);

	const onConfirmImport = useCallback((): void => {
		setPending((prev) => {
			if (!prev) return prev;
			const presetIds = selectPresetIds(prev.selection);
			if (presetIds.length === 0) return prev;
			void performImport(prev.request, presetIds);
			return null;
		});
	}, [performImport]);

	const onCancelImport = useCallback((): void => {
		setPending(null);
	}, []);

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
			if (el.getURL() !== "about:blank") setHasLoaded(true);
			syncNav();
		};
		const onReady = (): void => {
			readyRef.current = true;
			if (el.getURL() === "about:blank") {
				void el.loadURL(AICENTOS_TOKEN_URL).catch(() => setFailed(true));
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
	// 保活隐藏期间不轮询（导入按钮也点不到），切回再恢复。
	useEffect(() => {
		if (!active) return;
		const timer = window.setInterval(() => {
			const el = webviewRef.current;
			if (!el || !readyRef.current || !isAicentosOrigin(el.getURL())) return;
			void el
				.executeJavaScript(TAKE_PENDING_IMPORT_SCRIPT)
				.then((raw) => {
					if (!raw) return;
					if (!isAicentosOrigin(el.getURL())) return;
					const request = parseImportRequest(raw);
					if (request) handleImportRequest(request);
				})
				.catch(() => undefined);
		}, 600);
		return () => window.clearInterval(timer);
	}, [active, handleImportRequest]);

	// 保活显隐切换：隐藏暂停 guest 扫描；切回恢复并补注入（隐藏期间的导航不丢按钮）。
	useEffect(() => {
		const el = webviewRef.current;
		if (!el || !readyRef.current) return;
		if (active) {
			inject();
		} else {
			void el.executeJavaScript(buildSetScanPausedScript(true)).catch(() => undefined);
		}
	}, [active, inject]);

	return {
		partition: AICENTOS_PARTITION,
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
		pendingImport: pending
			? {
					name: pending.request.name || t("import.unnamed"),
					maskedKey: maskKey(pending.request.key),
					selection: pending.selection,
				}
			: null,
		onToggleProtocol,
		onConfirmImport,
		onCancelImport,
	};
}
