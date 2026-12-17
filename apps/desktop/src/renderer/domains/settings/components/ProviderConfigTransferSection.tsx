import { SettingRow, SettingSection } from "@centfox-org/theme-ui/settings";
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@centfox-org/ui";
import type { ModelsConfigData, ProviderConfigImportPreview } from "@preload/api.js";
import { modelCatalog } from "@shared/store/model-catalog";
import { showToast } from "@shared/store/toast-atoms";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { SETTINGS_SECTION } from "../registry";

type ImportPreviewOk = Extract<ProviderConfigImportPreview, { ok: true }>;

/**
 * 服务商配置导入/导出区。
 *
 * 安全口径：导出默认不含 API Key（文件常被分享/进 git，默认安全）；
 * 含 Key 需显式勾选并强提示。文件读写与密钥处理全在主进程，
 * 本组件只传勾选、展示预览，永不接触真实密钥。
 */
export function ProviderConfigTransferSection({ config }: { config: ModelsConfigData }): JSX.Element {
	const { t } = useTranslation("settings");
	// 历史遗留的 source: "magpie" 条目不导出：密钥只在本机网关有效，跨机无意义；改 key 转 template 后可导出。
	const exportable = useMemo(
		() =>
			Object.entries(config.providers)
				.filter(([, provider]) => provider.source !== "magpie")
				.map(([id, provider]) => ({ id, displayName: provider.displayName ?? id, baseUrl: provider.baseUrl })),
		[config.providers],
	);

	const [exportOpen, setExportOpen] = useState(false);
	const [exportSelected, setExportSelected] = useState<ReadonlySet<string>>(new Set());
	const [includeApiKeys, setIncludeApiKeys] = useState(false);
	const [busy, setBusy] = useState(false);
	const [importPreview, setImportPreview] = useState<ImportPreviewOk | null>(null);
	const [importSelected, setImportSelected] = useState<ReadonlySet<string>>(new Set());

	function toggle(set: ReadonlySet<string>, id: string, checked: boolean): Set<string> {
		const next = new Set(set);
		if (checked) next.add(id);
		else next.delete(id);
		return next;
	}

	function openExport(): void {
		setExportSelected(new Set(exportable.map((entry) => entry.id)));
		setIncludeApiKeys(false);
		setExportOpen(true);
	}

	async function confirmExport(): Promise<void> {
		setBusy(true);
		try {
			const result = await window.centfox.models.exportProviderConfig({
				providerIds: [...exportSelected],
				includeApiKeys,
			});
			if (result) {
				setExportOpen(false);
				showToast({
					variant: "success",
					message: t(result.includesApiKeys ? "providerTransferExportedWithKeys" : "providerTransferExported", {
						count: result.count,
					}),
				});
			}
		} catch (error) {
			showToast({
				variant: "error",
				message: t("providerTransferExportFailed", {
					message: error instanceof Error ? error.message : String(error),
				}),
			});
		} finally {
			setBusy(false);
		}
	}

	async function startImport(): Promise<void> {
		setBusy(true);
		try {
			const preview = await window.centfox.models.previewProviderConfigImport();
			if (!preview) return;
			if (!preview.ok) {
				showToast({ variant: "error", message: importErrorMessage(preview.code, preview.detail), durationMs: 8000 });
				return;
			}
			setImportPreview(preview);
			setImportSelected(new Set(preview.entries.map((entry) => entry.id)));
		} catch (error) {
			showToast({
				variant: "error",
				message: t("providerTransferImportFailed", {
					message: error instanceof Error ? error.message : String(error),
				}),
			});
		} finally {
			setBusy(false);
		}
	}

	function importErrorMessage(code: string, detail?: string): string {
		switch (code) {
			case "not-json":
				return t("providerTransferErrorNotJson");
			case "not-object":
				return t("providerTransferErrorNotObject");
			case "wrong-format":
				return t("providerTransferErrorWrongFormat");
			case "unsupported-version":
				return t("providerTransferErrorUnsupportedVersion", { detail: detail ?? "" });
			case "no-providers":
				return t("providerTransferErrorNoProviders");
			default:
				return t("providerTransferErrorInvalidEntry", { detail: detail ?? "" });
		}
	}

	async function confirmImport(): Promise<void> {
		if (!importPreview) return;
		setBusy(true);
		try {
			const result = await window.centfox.models.applyProviderConfigImport({
				token: importPreview.token,
				providerIds: [...importSelected],
				importedNameSuffix: t("providerTransferImportedNameSuffix"),
			});
			setImportPreview(null);
			await modelCatalog.revalidate({ force: true, sources: ["local"] });
			const needsKey = result.imported.filter((entry) => !entry.hasApiKey).length;
			showToast({
				variant: "success",
				message:
					needsKey > 0
						? t("providerTransferImportedNeedsKey", { count: result.imported.length, needsKey })
						: t("providerTransferImported", { count: result.imported.length }),
				durationMs: 8000,
			});
		} catch (error) {
			showToast({
				variant: "error",
				message: t("providerTransferImportFailed", {
					message: error instanceof Error ? error.message : String(error),
				}),
			});
		} finally {
			setBusy(false);
		}
	}

	return (
		<SettingSection
			section={SETTINGS_SECTION["models-provider-transfer"]}
			title={t("section_models-provider-transfer")}
			description={t("providerTransferDescription")}
		>
			<SettingRow title={t("providerTransferExport")} description={t("providerTransferExportHint")} border={false}>
				<div className="flex items-center gap-2">
					<Button variant="outline" size="sm" onClick={openExport} disabled={busy || exportable.length === 0}>
						<span className="icon-[solar--export-linear] h-3.5 w-3.5" aria-hidden="true" />
						{t("providerTransferExport")}
					</Button>
					<Button variant="outline" size="sm" onClick={() => void startImport()} disabled={busy}>
						<span className="icon-[solar--import-linear] h-3.5 w-3.5" aria-hidden="true" />
						{t("providerTransferImport")}
					</Button>
				</div>
			</SettingRow>
			{exportable.length === 0 && (
				<p className="px-4 pb-3 text-[12px] text-muted-foreground">{t("providerTransferNoProviders")}</p>
			)}

			<Dialog open={exportOpen} onOpenChange={(next) => !busy && setExportOpen(next)}>
				<DialogContent className="max-h-[min(90vh,720px)] overflow-y-auto sm:max-w-[520px] rounded-2xl p-6 gap-5 border border-border/60 bg-popover shadow-2xl">
					<DialogHeader className="gap-1 pr-6 text-left">
						<DialogTitle className="text-base font-semibold tracking-tight text-foreground">
							{t("providerTransferExportTitle")}
						</DialogTitle>
						<DialogDescription className="text-xs text-muted-foreground leading-normal">
							{t("providerTransferExportHint")}
						</DialogDescription>
					</DialogHeader>
					<div className="space-y-1">
						<label className="flex cursor-pointer items-center gap-2 px-1 py-1 text-[13px] font-medium">
							<input
								type="checkbox"
								className="accent-primary"
								checked={exportSelected.size === exportable.length && exportable.length > 0}
								onChange={(event) =>
									setExportSelected(
										event.currentTarget.checked ? new Set(exportable.map((entry) => entry.id)) : new Set(),
									)
								}
							/>
							{t("providerTransferSelectAll")}
						</label>
						{exportable.map((entry) => (
							<label
								key={entry.id}
								className="flex cursor-pointer items-center gap-2 rounded-lg px-1 py-1.5 text-[13px] hover:bg-accent/40"
							>
								<input
									type="checkbox"
									className="accent-primary"
									checked={exportSelected.has(entry.id)}
									onChange={(event) =>
										setExportSelected(toggle(exportSelected, entry.id, event.currentTarget.checked))
									}
								/>
								<span className="min-w-0 flex-1 truncate" title={entry.displayName}>
									{entry.displayName}
								</span>
								{entry.baseUrl && (
									<span className="max-w-[45%] truncate font-mono text-[11px] text-muted-foreground">
										{entry.baseUrl.replace(/^https?:\/\//, "")}
									</span>
								)}
							</label>
						))}
					</div>
					<div className="space-y-2">
						<label className="flex cursor-pointer items-center gap-2 text-[13px] font-medium">
							<input
								type="checkbox"
								className="accent-primary"
								checked={includeApiKeys}
								onChange={(event) => setIncludeApiKeys(event.currentTarget.checked)}
							/>
							{t("providerTransferIncludeApiKeys")}
						</label>
						{includeApiKeys && (
							<p
								role="alert"
								className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-[12px] text-destructive"
							>
								<span className="icon-[solar--danger-triangle-linear] mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
								{t("providerTransferIncludeApiKeysWarning")}
							</p>
						)}
					</div>
					<div className="flex justify-end gap-2">
						<Button variant="outline" size="sm" onClick={() => setExportOpen(false)} disabled={busy}>
							{t("providerTransferCancel")}
						</Button>
						<Button
							variant="primary"
							size="sm"
							onClick={() => void confirmExport()}
							disabled={busy || exportSelected.size === 0}
						>
							{t("providerTransferExportConfirm", { count: exportSelected.size })}
						</Button>
					</div>
				</DialogContent>
			</Dialog>

			<Dialog open={importPreview !== null} onOpenChange={(next) => !busy && !next && setImportPreview(null)}>
				<DialogContent className="max-h-[min(90vh,720px)] overflow-y-auto sm:max-w-[520px] rounded-2xl p-6 gap-5 border border-border/60 bg-popover shadow-2xl">
					<DialogHeader className="gap-1 pr-6 text-left">
						<DialogTitle className="text-base font-semibold tracking-tight text-foreground">
							{t("providerTransferImportTitle")}
							{importPreview && (
								<span className="ml-2 font-mono text-[12px] font-normal text-muted-foreground">
									{importPreview.fileName}
								</span>
							)}
						</DialogTitle>
						<DialogDescription className="text-xs text-muted-foreground leading-normal">
							{t("providerTransferImportHint")}{" "}
							{importPreview &&
								t(importPreview.includesApiKeys ? "providerTransferFileIncludesKeys" : "providerTransferFileNoKeys")}
						</DialogDescription>
					</DialogHeader>
					<div className="space-y-1">
						{importPreview?.entries.map((entry) => (
							<label
								key={entry.id}
								className="flex cursor-pointer items-center gap-2 rounded-lg px-1 py-1.5 text-[13px] hover:bg-accent/40"
							>
								<input
									type="checkbox"
									className="accent-primary"
									checked={importSelected.has(entry.id)}
									onChange={(event) =>
										setImportSelected(toggle(importSelected, entry.id, event.currentTarget.checked))
									}
								/>
								<span className="min-w-0 flex-1">
									<span className="block truncate" title={entry.displayName}>
										{entry.displayName}
									</span>
									<span className="block truncate text-[11px] text-muted-foreground">
										{t("providerTransferModelsCount", { count: entry.modelCount })}
										{" · "}
										{t(entry.hasApiKey ? "providerTransferHasKey" : "providerTransferNoKey")}
										{entry.conflicts && ` · ${t("providerTransferConflict")}`}
									</span>
								</span>
								{entry.baseUrl && (
									<span className="max-w-[40%] truncate font-mono text-[11px] text-muted-foreground">
										{entry.baseUrl.replace(/^https?:\/\//, "")}
									</span>
								)}
							</label>
						))}
					</div>
					<div className="flex justify-end gap-2">
						<Button variant="outline" size="sm" onClick={() => setImportPreview(null)} disabled={busy}>
							{t("providerTransferCancel")}
						</Button>
						<Button
							variant="primary"
							size="sm"
							onClick={() => void confirmImport()}
							disabled={busy || importSelected.size === 0}
						>
							{t("providerTransferImportConfirm", { count: importSelected.size })}
						</Button>
					</div>
				</DialogContent>
			</Dialog>
		</SettingSection>
	);
}
