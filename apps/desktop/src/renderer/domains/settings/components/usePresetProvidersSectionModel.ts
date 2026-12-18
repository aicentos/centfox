import type { PresetProviderModelTestState } from "@centfox-org/theme-ui/settings";
import type { ModelKind, ModelsConfigData, PresetError, PresetProviderInfo } from "@preload/api.js";
import { confirmDialogAtom } from "@shared/store/atoms";
import { magpieHandoverDialogAtom } from "@shared/store/magpie-handover-atoms";
import { showToast } from "@shared/store/toast-atoms";
import type { TFunction } from "i18next";
import { useSetAtom } from "jotai";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { applyTestResults, diffSyncModels, runWithConcurrency } from "./model-batch";
import { translateModelTestError } from "./model-test-error";
import { isInvalidKey, translatePresetError } from "./translatePresetError";

type ProviderEntry = ModelsConfigData["providers"][string];
type ModelCost = { input: number; output: number; cacheRead: number; cacheWrite: number };
type CostLabelKey = "costInput" | "costCacheRead" | "costCacheWrite" | "costOutput";

export interface PresetProviderModelRow {
	reasoningLevels?: readonly string[];
	disabled?: boolean;
	kind?: ModelKind;
	id: string;
	name: string;
	contextWindow?: number;
	hasVision: boolean;
	hasReasoning: boolean;
	price: string | null;
}

export interface PresetProviderRow {
	id: string;
	/** 对应预置 id；导入新增的条目 id 与预置不同时靠它拉取/同步。 */
	templateId?: string;
	displayName: string;
	api: string;
	baseUrl?: string;
	icon?: string;
	/** 由外部程序接入并管理(如 Magpie):只展示是否已接入与模型,不能启用、改 key 或删除。 */
	managedBy?: "magpie";
	models: NonNullable<ProviderEntry["models"]>;
	modelRows: PresetProviderModelRow[];
	offline: boolean;
	adopted: boolean;
	/** 已采纳且未被暂停；徽标与开关都看这一个值。 */
	enabled: boolean;
	isOpen: boolean;
	isExpanded: boolean;
	refreshing: boolean;
	hasApiKey: boolean;
	/** 该行最近一次拉取模型失败的原因。 */
	modelsError: string | null;
}

export interface PresetProvidersSectionLabels {
	title: string;
	loading: string;
	noPresetProviders: string;
	enabled: string;
	deprecated: string;
	collapseModels: string;
	viewModels: string;
	modelsCount: (count: number) => string;
	collapse: string;
	cancel: string;
	changeKey: string;
	remove: string;
	enable: string;
	/** 行尾开关的无障碍名称，含服务商名便于区分。 */
	toggleProvider: (provider: string) => string;
	/** 逐行连通测试的按钮名称与结果提示。 */
	testModel: (model: string) => string;
	testOk: string;
	testFailed: string;
	/** 外部管理且已接入时，副标题里模型数后面的说明，如「由 Magpie 管理」。 */
	managedConnected: string;
	/** 外部管理但还没接入时的副标题，告诉用户去哪里接入。 */
	managedNotConnected: string;
	/** 外部管理的行右侧按钮，打开接入说明。 */
	managedGuide: string;
	/** API Key 弹窗里的字段名。 */
	apiKeyLabel: string;
	apiKeyDirect: (provider: string) => string;
	apiKeyPlaceholder: string;
	encryptedApiKeyPlaceholder: string;
	save: string;
	noModels: string;
	noMatchingModels: string;
	searchModels: (provider: string) => string;
	clearModelSearch: string;
	modelListLabel: (provider: string) => string;
	thinking: string;
	perMillionTokens: string;
	refreshModels: string;
	refreshingModels: string;
	batchTestModels: string;
	cancelBatchTest: string;
	enableAvailableModels: string;
	syncChannelModels: string;
	syncingChannelModels: string;
	modelDisabled: string;
	refreshCatalog: string;
	copyApiKey: string;
}

export interface PresetProvidersSectionModel {
	rows: PresetProviderRow[];
	error: string | null;
	loading: boolean;
	/** Per-provider draft API keys (always-visible enable inputs need independent drafts). */
	draftKeys: Record<string, string>;
	saving: boolean;
	labels: PresetProvidersSectionLabels;
	onToggleExpanded: (row: PresetProviderRow) => void;
	onToggleEditor: (row: PresetProviderRow) => void;
	onDraftKeyChange: (rowId: string, key: string) => void;
	onAdopt: (row: PresetProviderRow) => Promise<void>;
	onRemove: (row: PresetProviderRow) => Promise<void>;
	/** 暂停 / 恢复一个已采纳的服务商：只翻 disabled，密钥与模型都保留。 */
	onToggleEnabled: (row: PresetProviderRow, enabled: boolean) => Promise<void>;
	/** 逐行测试某个模型能否连通。 */
	onTestModel: (rowId: string, model: string) => Promise<void>;
	modelTestStates: Readonly<Record<string, PresetProviderModelTestState>>;
	onRefreshModels: (row: PresetProviderRow) => Promise<void>;
	/** 批量真实测试该服务商勾选的模型（受控并发，可取消）。 */
	onBatchTestModels: (row: PresetProviderRow, ids: readonly string[]) => Promise<void>;
	onCancelBatchTest: () => void;
	batchTestingId: string | null;
	/** 按最近测试结果一键只启用通过的模型。 */
	onEnableAvailableModels: (row: PresetProviderRow, ids?: readonly string[]) => Promise<void>;
	onCopyApiKey: (row: PresetProviderRow) => Promise<void>;
	/** 当前默认模型 key，模型行打标用。 */
	defaultModel?: string;
	/** 每行上次批量操作结果文案（测试/启用/同步），工具栏下方展示。 */
	lastBatchResults: Readonly<Record<string, string>>;
	/** 外部管理的行(Magpie)打开接入说明弹窗。 */
	onOpenManagedGuide: () => void;
	/** 手动重拉公共目录(models.dev)。 */
	refreshingCatalog: boolean;
	onRefreshCatalog: () => Promise<void>;
}

const EMPTY_MODEL_ROWS: PresetProviderModelRow[] = [];

export function usePresetProvidersSectionModel({
	config,
	saveConfig,
}: {
	config: ModelsConfigData;
	saveConfig: (config: ModelsConfigData) => Promise<void>;
}): PresetProvidersSectionModel {
	const { t, i18n } = useTranslation("settings");
	const setConfirm = useSetAtom(confirmDialogAtom);
	const setMagpieHandoverDialog = useSetAtom(magpieHandoverDialogAtom);
	const [presets, setPresets] = useState<PresetProviderInfo[]>([]);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);
	/** Only used for adopted providers' "change key" panel. */
	const [openId, setOpenId] = useState<string | null>(null);
	const [expandedId, setExpandedId] = useState<string | null>(null);
	const [draftKeys, setDraftKeys] = useState<Record<string, string>>({});
	const [saving, setSaving] = useState(false);
	const [refreshingId, setRefreshingId] = useState<string | null>(null);
	const [modelsErrors, setModelsErrors] = useState<Record<string, string>>({});
	const [refreshingCatalog, setRefreshingCatalog] = useState(false);
	const [lastBatchResults, setLastBatchResults] = useState<Record<string, string>>({});
	const noteBatchResult = useCallback((rowId: string, message: string): void => {
		setLastBatchResults((prev) => ({ ...prev, [rowId]: message }));
	}, []);

	const load = useCallback(async () => {
		setLoading(true);
		setError(null);
		try {
			const result = await window.centfox.models.listPresets();
			setPresets(result.providers);
			// 公共目录连缓存都没有时把原因摆出来,别让用户对着 0 个模型猜。
			if (result.catalogError) {
				console.error(
					`[preset-providers] models.dev 公共目录不可达，已退到随包快照（${result.catalogFetchedAt ?? "?"}）：`,
					result.catalogError,
				);
				const time = result.catalogFetchedAt ? formatSyncedAt(result.catalogFetchedAt, i18n.language) : "?";
				setError(`${t("catalogUnavailable", { time })} ${translatePresetError(result.catalogError, t)}`);
			} else {
				setError(null);
			}
		} catch {
			setError(t("fetchFailed"));
		} finally {
			setLoading(false);
		}
	}, [i18n.language, t]);

	useEffect(() => {
		void load();
		// 目录是后台刷新的:拉到新数据后重新列一遍,不必让用户手动重试。
		return window.centfox.models.onPresetsUpdated(() => void load());
	}, [load]);

	const rows = useMemo(() => {
		const presetIds = new Set(presets.map((preset) => preset.id));
		// 早期由服务端模板采纳、现已不在内置目录里的条目:保留展示,标记为已下线。
		const orphaned: BaseRow[] = Object.entries(config.providers)
			.filter(([id, provider]) => provider.source === "template" && !presetIds.has(id))
			.map(([id, provider]) => ({
				id,
				// 导入新增等条目 templateId 仍在目录里：扶正为正常行（可刷新/同步/开关），
				// 只有模板已下线的才算 offline。
				templateId: provider.templateId,
				displayName: provider.displayName ?? id,
				api: provider.api ?? "",
				baseUrl: provider.baseUrl,
				icon: provider.icon,
				models: provider.models ?? [],
				offline: !(provider.templateId && presetIds.has(provider.templateId)),
			}));
		const presetRows: BaseRow[] = presets.map((preset) => ({
			id: preset.id,
			templateId: preset.id,
			displayName: preset.displayName,
			api: preset.api,
			baseUrl: config.providers[preset.id]?.baseUrl ?? preset.baseUrl,
			icon: preset.icon,
			managedBy: preset.managedBy,
			// 已启用的用账号实际可用的 /models 结果,未启用的展示 models.dev 公共目录。
			// 外部管理的只认它自己写进来的那一条,没接入就是空的。
			models: preset.managedBy
				? config.providers[preset.id]?.source === preset.managedBy
					? (config.providers[preset.id]?.models ?? [])
					: []
				: (config.providers[preset.id]?.models ?? preset.catalogModels),
			offline: false,
		}));

		return [...presetRows, ...orphaned].map((row) => {
			// 外部管理的以它写进来的条目为准,其余以 Centfox 采纳的预设为准。
			const adopted = config.providers[row.id]?.source === (row.managedBy ?? "template");
			const isExpanded = expandedId === row.id;
			return {
				...row,
				// 折叠中的服务商不展示模型清单，跳过全量模型行映射，避免在展开单个服务商或切换开关时白算几百条。
				modelRows: isExpanded ? row.models.map((model) => toModelRow(model, t)) : EMPTY_MODEL_ROWS,
				adopted,
				enabled: adopted && !config.providers[row.id]?.disabled,
				isOpen: openId === row.id,
				isExpanded,
				refreshing: refreshingId === row.id,
				hasApiKey: Boolean(config.providers[row.id]?.apiKey),
				modelsError: modelsErrors[row.id] ?? null,
			};
		});
	}, [config.providers, expandedId, modelsErrors, openId, presets, refreshingId, t]);

	const handleToggleEditor = useCallback((row: PresetProviderRow): void => {
		if (row.isOpen) {
			setOpenId(null);
			return;
		}
		setOpenId(row.id);
		setDraftKeys((prev) => ({
			...prev,
			[row.id]: prev[row.id] ?? "",
		}));
	}, []);

	const handleToggleExpanded = useCallback((row: PresetProviderRow): void => {
		setExpandedId(row.isExpanded ? null : row.id);
	}, []);

	const handleDraftKeyChange = useCallback((rowId: string, key: string): void => {
		setDraftKeys((prev) => ({ ...prev, [rowId]: key }));
	}, []);

	const copyApiKey = useCallback(
		async (row: PresetProviderRow): Promise<void> => {
			try {
				const copied = await window.centfox.models.copyApiKey(row.id);
				showToast({
					variant: copied ? "success" : "error",
					message: t(copied ? "apiKeyCopied" : "apiKeyCopyFailed"),
				});
			} catch {
				showToast({ variant: "error", message: t("apiKeyCopyFailed") });
			}
		},
		[t],
	);

	const adopt = useCallback(
		async (row: PresetProviderRow): Promise<void> => {
			const baseUrl = row.baseUrl;
			const key = (draftKeys[row.id] ?? "").trim();
			if (!key) return;
			setSaving(true);
			try {
				// 填 key 即校验:拉不到模型一律不落盘、不启用。
				// 预设服务商全是云端 API,拉不通时启用它也没有任何模型可用;放行「非认证类失败」
				// 会让用户以为已生效,还得自己去发现它是个空壳。面板与草稿保留,改完再点一次即可。
				// 已下线的旧条目不在内置目录里,没有可校验的上游,只改 key 不校验。
				const fetched = row.offline ? null : await refreshModels(row.templateId ?? row.id, key, baseUrl);
				if (fetched && (fetched.error || fetched.models.length === 0)) {
					const error = fetched.error ?? { code: "empty-models" as const };
					notifyKeyRejected(row.displayName, error, t);
					setModelsErrors((prev) => withError(prev, row.id, error, t));
					return;
				}
				setModelsErrors((prev) => withError(prev, row.id, undefined, t));
				// 改 key 重新启用时整条重写,用户手加的请求头要带过来。
				const headers = config.providers[row.id]?.headers;
				try {
					await saveConfig({
						...config,
						providers: {
							...config.providers,
							[row.id]: {
								source: "template",
								templateId: row.templateId ?? row.id,
								displayName: row.displayName,
								icon: row.icon,
								api: row.api,
								baseUrl,
								apiKey: key,
								...(headers ? { headers } : {}),
								models: fetched ? diffSyncModels(row.models, fetched.models).merged : row.models,
								...(fetched ? { modelsSyncedAt: new Date().toISOString() } : {}),
							},
						},
					});
				} catch (err) {
					notifySaveFailed(row.displayName, err, t);
					return;
				}
				setOpenId((current) => (current === row.id ? null : current));
				setDraftKeys((prev) => {
					const next = { ...prev };
					delete next[row.id];
					return next;
				});
			} finally {
				setSaving(false);
			}
		},
		[config, draftKeys, saveConfig, t],
	);

	/** 同步渠道模型：重拉上游列表 diff 合并，保留本地停用选择，汇报新增/移除。 */
	const refresh = useCallback(
		async (row: PresetProviderRow): Promise<void> => {
			const provider = config.providers[row.id];
			if (!provider?.apiKey) return;
			setRefreshingId(row.id);
			try {
				const result = await refreshModels(row.templateId ?? row.id, undefined, provider.baseUrl, row.id);
				setModelsErrors((prev) => withError(prev, row.id, result.error, t));
				if (result.error) {
					notifyPresetError(row.displayName, result.error, t);
				}
				if (result.models.length === 0) return;
				const diff = diffSyncModels(provider.models ?? [], result.models);
				const applySync = async (): Promise<void> => {
					try {
						await saveConfig({
							...config,
							providers: {
								...config.providers,
								[row.id]: { ...provider, models: diff.merged, modelsSyncedAt: new Date().toISOString() },
							},
						});
					} catch (err) {
						notifySaveFailed(row.displayName, err, t);
						return;
					}
					noteBatchResult(
						row.id,
						t("lastSyncResult", {
							time: formatClockTime(i18n.language),
							added: diff.addedIds.length,
							removed: diff.removedIds.length,
							total: diff.merged.length,
						}),
					);
					showToast({
						variant: "success",
						message: t("modelsSynced", {
							provider: row.displayName,
							added: diff.addedIds.length,
							removed: diff.removedIds.length,
							total: diff.merged.length,
						}),
					});
				};
				// 同步先出 diff 预览再确认：新增/移除/保留禁用一目了然，取消则不落盘。
				const previewLines = [
					t("syncPreviewSummary", {
						added: diff.addedIds.length,
						removed: diff.removedIds.length,
						keptDisabled: diff.keptDisabledIds.length,
						total: diff.merged.length,
					}),
					...(diff.addedIds.length ? [t("syncPreviewAdded", { models: previewModelList(diff.addedIds) })] : []),
					...(diff.removedIds.length
						? [t("syncPreviewRemoved", { models: previewModelList(diff.removedIds) })]
						: []),
					...(diff.keptDisabledIds.length
						? [t("syncPreviewKeptDisabled", { models: previewModelList(diff.keptDisabledIds) })]
						: []),
				];
				setConfirm({
					title: t("syncPreviewTitle", { provider: row.displayName }),
					message: previewLines.join("\n"),
					confirmLabel: t("syncPreviewConfirm"),
					onConfirm: () => {
						void applySync();
					},
				});
			} finally {
				setRefreshingId(null);
			}
		},
		[config, i18n.language, noteBatchResult, saveConfig, setConfirm, t],
	);

	/** 手动重拉公共目录:清冷却强制重试,失败把原文打进控制台并显示出来。 */
	const refreshCatalog = useCallback(async (): Promise<void> => {
		setRefreshingCatalog(true);
		try {
			const result = await window.centfox.models.refreshPresetCatalog();
			if (result.ok) {
				console.info(
					`[preset-providers] models.dev 目录已更新，共 ${result.modelCount} 个模型（${result.elapsedMs}ms）`,
				);
				showToast({
					variant: "success",
					message: t("catalogRefreshed", { count: result.modelCount }),
				});
			} else {
				console.error("[preset-providers] 刷新 models.dev 目录失败：", result.error);
				showToast({
					variant: "error",
					title: t("catalogRefreshFailed"),
					message: translatePresetError(result.error ?? { code: "network" }, t),
					durationMs: 8000,
				});
			}
			await load();
		} catch (err) {
			console.error("[preset-providers] 刷新 models.dev 目录异常：", err);
			showToast({
				variant: "error",
				title: t("catalogRefreshFailed"),
				message: translatePresetError({ code: "network", detail: String(err) }, t),
				durationMs: 8000,
			});
		} finally {
			setRefreshingCatalog(false);
		}
	}, [load, t]);

	const performRemove = useCallback(
		async (row: PresetProviderRow): Promise<void> => {
			const providers = { ...config.providers };
			delete providers[row.id];
			const defaultModel = config.defaultModel?.startsWith(`${row.id}/`) ? undefined : config.defaultModel;
			await saveConfig({ ...config, defaultModel, providers });
			if (openId === row.id) setOpenId(null);
			setModelsErrors((prev) => withError(prev, row.id, undefined, t));
			setDraftKeys((prev) => {
				if (!(row.id in prev)) return prev;
				const next = { ...prev };
				delete next[row.id];
				return next;
			});
		},
		[config, openId, saveConfig, t],
	);

	// 移除会连同本地保存的 Key 和模型配置一起删掉，且无法撤销，所以先二次确认；
	// 真正执行放在确认回调里，点「取消」什么都不会发生。
	/** 真实可用性测试状态；结果留在行上直到下次测试，一键启用据此启停。 */
	const [modelTestStates, setModelTestStates] = useState<Record<string, PresetProviderModelTestState>>({});
	const [batchTestingId, setBatchTestingId] = useState<string | null>(null);
	const batchCancelRef = useRef(false);

	const testOneModel = useCallback(
		async (rowId: string, model: string): Promise<boolean> => {
			const key = `${rowId}/${model}`;
			setModelTestStates((prev) => ({ ...prev, [key]: { status: "testing" } }));
			try {
				const result = await window.centfox.models.testModel(rowId, model);
				setModelTestStates((prev) => ({
					...prev,
					[key]: result.ok
						? { status: "ok", durationMs: result.durationMs, testedAt: Date.now() }
						: {
								status: "fail",
								durationMs: result.durationMs,
								testedAt: Date.now(),
								...translateModelTestError(result, t),
							},
				}));
				return result.ok;
			} catch (err) {
				setModelTestStates((prev) => ({
					...prev,
					[key]: {
						status: "fail",
						testedAt: Date.now(),
						...translateModelTestError(
							{ errorCode: "network", error: err instanceof Error ? err.message : String(err) },
							t,
						),
					},
				}));
				return false;
			}
		},
		[t],
	);

	const testModel = useCallback(
		async (rowId: string, model: string): Promise<void> => {
			await testOneModel(rowId, model);
		},
		[testOneModel],
	);

	/** 批量测试勾选的模型：4 并发，取消后不再调度新模型（在飞的等其结束）。 */
	const batchTestModels = useCallback(
		async (row: PresetProviderRow, ids: readonly string[]): Promise<void> => {
			if (batchTestingId || !row.adopted || !row.hasApiKey) return;
			const selected = new Set(ids);
			const targets = [...new Set(row.models.map((model) => model.id))].filter((id) => selected.has(id));
			if (!targets.length) return;
			batchCancelRef.current = false;
			setBatchTestingId(row.id);
			let ok = 0;
			let fail = 0;
			try {
				await runWithConcurrency(
					targets,
					4,
					async (modelId) => {
						if (await testOneModel(row.id, modelId)) ok += 1;
						else fail += 1;
					},
					() => batchCancelRef.current,
				);
			} finally {
				setBatchTestingId(null);
			}
			const cancelled = targets.length - ok - fail;
			noteBatchResult(
				row.id,
				t("lastBatchTestResult", {
					time: formatClockTime(i18n.language),
					ok,
					fail,
					total: targets.length,
				}),
			);
			showToast({
				variant: fail === 0 && cancelled === 0 ? "success" : ok === 0 && cancelled === 0 ? "error" : "warning",
				message:
					cancelled > 0
						? t("batchTestSummaryCancelled", { provider: row.displayName, ok, fail, cancelled })
						: t("batchTestSummary", { provider: row.displayName, ok, fail, total: targets.length }),
				durationMs: 6000,
			});
		},
		[batchTestingId, i18n.language, noteBatchResult, t, testOneModel],
	);

	const cancelBatchTest = useCallback((): void => {
		batchCancelRef.current = true;
	}, []);

	/** 一键启用可用：按最近测试结果启停，没测过的保持原样。 */
	const enableAvailableModels = useCallback(
		async (row: PresetProviderRow, ids?: readonly string[]): Promise<void> => {
			const provider = config.providers[row.id];
			if (!provider?.models) {
				showToast({ variant: "warning", message: t("enableAvailableNoResults") });
				return;
			}
			const results = new Map<string, boolean>();
			const scope = ids?.length ? new Set(ids) : null;
			for (const model of provider.models) {
				if (scope && !scope.has(model.id)) continue;
				const state = modelTestStates[`${row.id}/${model.id}`];
				if (state?.status === "ok") results.set(model.id, true);
				else if (state?.status === "fail") results.set(model.id, false);
			}
			if (results.size === 0) {
				showToast({ variant: "warning", message: t("enableAvailableNoResults") });
				return;
			}
			const models = applyTestResults(provider.models, results);
			const enabledCount = models.filter(
				(model) => !model.disabled && (model.kind === undefined || model.kind === "chat"),
			).length;
			try {
				await saveConfig({
					...config,
					providers: { ...config.providers, [row.id]: { ...provider, models } },
				});
			} catch (err) {
				notifySaveFailed(row.displayName, err, t);
				return;
			}
			noteBatchResult(
				row.id,
				t("lastEnableAvailableResult", {
					time: formatClockTime(i18n.language),
					enabled: enabledCount,
					total: models.length,
				}),
			);
			showToast({
				variant: "success",
				message: t("enableAvailableDone", {
					provider: row.displayName,
					enabled: enabledCount,
					total: models.length,
				}),
			});
		},
		[config, i18n.language, modelTestStates, noteBatchResult, saveConfig, t],
	);

	const toggleEnabled = useCallback(
		async (row: PresetProviderRow, enabled: boolean): Promise<void> => {
			const provider = config.providers[row.id];
			// 未采纳时开关是「关」，拨开等于启用：打开填 key 的弹窗。
			// 只关闭是空操作——没启用过的东西没有「暂停」可言。
			if (!row.adopted || provider?.source !== "template") {
				if (!enabled) return;
				handleToggleEditor(row);
				return;
			}
			const providers = {
				...config.providers,
				[row.id]: { ...provider, disabled: enabled ? undefined : true },
			};
			// 暂停的正是默认模型所属服务商时，默认一并清掉，避免新会话挑一个关掉的提供方。
			const defaultModel =
				!enabled && config.defaultModel?.startsWith(`${row.id}/`) ? undefined : config.defaultModel;
			await saveConfig({ ...config, defaultModel, providers });
		},
		[config, handleToggleEditor, saveConfig],
	);

	const remove = useCallback(
		(row: PresetProviderRow): Promise<void> => {
			setConfirm({
				title: t("removeProviderTitle", { provider: row.displayName }),
				message: t("removeProviderConfirm", { provider: row.displayName }),
				confirmLabel: t("remove"),
				variant: "danger",
				onConfirm: () => {
					void performRemove(row);
				},
			});
			return Promise.resolve();
		},
		[performRemove, setConfirm, t],
	);

	return {
		rows,
		error,
		loading,
		draftKeys,
		saving,
		labels: {
			title: t("presetProviders"),
			loading: t("loading"),
			noPresetProviders: t("noPresetProviders"),
			enabled: t("enabled"),
			deprecated: t("deprecated"),
			collapseModels: t("collapseModels"),
			viewModels: t("viewModels"),
			modelsCount: (count: number) => t("modelsCount", { count }),
			collapse: t("collapse"),
			cancel: t("cancel"),
			changeKey: t("changeKey"),
			remove: t("remove"),
			enable: t("enable"),
			apiKeyDirect: (provider: string) => t("apiKeyDirect", { provider }),
			apiKeyPlaceholder: t("presetApiKeyPlaceholder"),
			encryptedApiKeyPlaceholder: t("replaceApiKeyPlaceholder"),
			save: t("save"),
			noModels: t("noModels"),
			noMatchingModels: t("noMatchingModels"),
			searchModels: (provider: string) => t("searchModels", { provider }),
			clearModelSearch: t("clearModelSearch"),
			modelListLabel: (provider: string) => t("modelListLabel", { provider }),
			thinking: t("thinking"),
			perMillionTokens: t("perMillionTokens"),
			refreshModels: t("refreshModels"),
			refreshingModels: t("refreshingModels"),
			batchTestModels: t("batchTestModels"),
			cancelBatchTest: t("cancelBatchTest"),
			enableAvailableModels: t("enableAvailableModels"),
			syncChannelModels: t("syncChannelModels"),
			syncingChannelModels: t("syncingChannelModels"),
			modelDisabled: t("modelDisabled"),
			refreshCatalog: t("refreshCatalog"),
			copyApiKey: t("copyApiKey"),
			apiKeyLabel: t("apiKeyLabel"),
			testModel: (model: string) => t("testModel", { model }),
			testOk: t("testOk"),
			testFailed: t("testFailed"),
			toggleProvider: (provider: string) => t("toggleProvider", { provider }),
			managedConnected: t("managedByMagpie"),
			managedNotConnected: t("connectInMagpie"),
			managedGuide: t("magpieGuide"),
		},
		onToggleExpanded: handleToggleExpanded,
		onToggleEditor: handleToggleEditor,
		onDraftKeyChange: handleDraftKeyChange,
		onAdopt: adopt,
		onRemove: remove,
		onToggleEnabled: toggleEnabled,
		onTestModel: testModel,
		modelTestStates,
		onRefreshModels: refresh,
		onBatchTestModels: batchTestModels,
		onCancelBatchTest: cancelBatchTest,
		batchTestingId,
		onEnableAvailableModels: enableAvailableModels,
		onCopyApiKey: copyApiKey,
		defaultModel: config.defaultModel,
		lastBatchResults,
		onOpenManagedGuide: () => setMagpieHandoverDialog({ reason: "guide" }),
		refreshingCatalog,
		onRefreshCatalog: refreshCatalog,
	};
}

function toModelRow(
	model: NonNullable<ProviderEntry["models"]>[number],
	t: TFunction<"settings">,
): PresetProviderModelRow {
	return {
		id: model.id,
		...(model.disabled ? { disabled: true } : {}),
		...(model.kind ? { kind: model.kind } : {}),
		name: model.name || model.id,
		contextWindow: model.contextWindow,
		hasVision: model.input?.includes("image") ?? false,
		hasReasoning: Boolean(model.reasoning),
		...(model.reasoningLevels && model.reasoningLevels.length > 0 ? { reasoningLevels: model.reasoningLevels } : {}),
		price: formatPrice(model.cost, t),
	};
}

interface BaseRow {
	id: string;
	templateId?: string;
	displayName: string;
	api: string;
	baseUrl?: string;
	icon?: string;
	managedBy?: "magpie";
	models: NonNullable<ProviderEntry["models"]>;
	offline: boolean;
}

async function refreshModels(
	providerId: string,
	apiKey?: string,
	baseUrl?: string,
	savedProviderId?: string,
): Promise<{ models: NonNullable<ProviderEntry["models"]>; error?: PresetError }> {
	try {
		return await window.centfox.models.refreshPresetModels(providerId, apiKey, baseUrl, savedProviderId);
	} catch (err) {
		return { models: [], error: { code: "network", detail: err instanceof Error ? err.message : String(err) } };
	}
}

/** 错误既进行内提示,也进全局通知——设置页可能已经滚走了,行内那行字看不见。 */
function notifyPresetError(provider: string, error: PresetError, t: TFunction<"settings">): void {
	// 密钥被拒是最常见也最需要一眼认出的失败,不能淹没在笼统的「拉取失败」标题里。
	const title = isInvalidKey(error) ? t("keyRejected", { provider }) : t("modelsRefreshFailed", { provider });
	showToast({ variant: "error", title, message: translatePresetError(error, t), durationMs: 8000 });
}

/** 启用被挡下时的提示。必须说清「没保存」,否则用户会以为已经生效。 */
function notifyKeyRejected(provider: string, error: PresetError, t: TFunction<"settings">): void {
	showToast({
		variant: "error",
		title: isInvalidKey(error) ? t("keyRejected", { provider }) : t("keyNotVerified", { provider }),
		message: `${translatePresetError(error, t)} ${t("keyRejectedHint")}`,
		durationMs: 8000,
	});
}

/** 落盘失败必须明说未生效，原文降级为技术细节。 */
function notifySaveFailed(provider: string, err: unknown, t: TFunction<"settings">): void {
	const detail = (err instanceof Error ? err.message : String(err)).slice(0, 200);
	showToast({
		variant: "error",
		message: `${t("modelsSaveFailed", { provider })} ${t("presetErrorDetail", { detail })}`,
		durationMs: 8000,
	});
}

function withError(
	prev: Record<string, string>,
	id: string,
	error: PresetError | undefined,
	t: TFunction<"settings">,
): Record<string, string> {
	if (error) return { ...prev, [id]: translatePresetError(error, t) };
	if (!(id in prev)) return prev;
	const next = { ...prev };
	delete next[id];
	return next;
}

function formatSyncedAt(iso: string, locale: string): string {
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return iso;
	return date.toLocaleString(locale, { dateStyle: "short", timeStyle: "short" });
}

function formatPrice(cost: ModelCost | undefined, t: (key: CostLabelKey) => string): string | null {
	if (!cost) return null;
	const num = (n: number) => (Number.isInteger(n) ? String(n) : parseFloat(n.toFixed(6)).toString());
	const parts: string[] = [];
	if (cost.input) parts.push(`${t("costInput")} $${num(cost.input)}`);
	if (cost.cacheRead) parts.push(`${t("costCacheRead")} $${num(cost.cacheRead)}`);
	if (cost.cacheWrite) parts.push(`${t("costCacheWrite")} $${num(cost.cacheWrite)}`);
	if (cost.output) parts.push(`${t("costOutput")} $${num(cost.output)}`);
	if (parts.length === 0) return null;
	return parts.join(" · ");
}

function formatClockTime(locale: string): string {
	return new Date().toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
}

/** diff 预览里列模型名，超过 8 个折叠计数，避免弹窗被刷屏。 */
function previewModelList(ids: readonly string[]): string {
	const shown = ids.slice(0, 8).join(", ");
	return ids.length > 8 ? `${shown} … (+${ids.length - 8})` : shown;
}
