import { SettingRow, SettingSection } from "@centfox-org/theme-ui/settings";
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Input } from "@centfox-org/ui";
import type {
	DesktopSessionHistoryInfo,
	ExternalSessionMeta,
	ExternalSessionPreview,
	ExternalSessionSource,
	SessionExportFormat,
	SessionImportConflictStrategy,
} from "@preload/api.js";
import { showToast } from "@shared/store/toast-atoms";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { SETTINGS_SECTION } from "../registry";

/**
 * 会话迁移区：扫描导入本机 Claude Code / Codex 会话，导出自有会话
 * Markdown/JSON，导入 Centfox 导出的 JSON。文件读写全在主进程，
 * 本组件只传勾选与路径标识，展示元数据与预览。
 */
export function SessionTransferSection(): JSX.Element {
	const { t } = useTranslation("settings");
	const [busy, setBusy] = useState(false);
	const [scanOpen, setScanOpen] = useState(false);
	const [scanning, setScanning] = useState(false);
	const [metas, setMetas] = useState<ExternalSessionMeta[]>([]);
	const [query, setQuery] = useState("");
	const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
	const [preview, setPreview] = useState<ExternalSessionPreview | null>(null);
	const [exportOpen, setExportOpen] = useState(false);
	const [ownSessions, setOwnSessions] = useState<DesktopSessionHistoryInfo[]>([]);
	const [sourceFilter, setSourceFilter] = useState<ExternalSessionSource | "all">("all");
	const [exportSelected, setExportSelected] = useState<ReadonlySet<string>>(new Set());
	const [conflict, setConflict] = useState<SessionImportConflictStrategy>("skip");

	const sourceCounts = useMemo(() => {
		const counts = new Map<ExternalSessionSource, number>();
		for (const meta of metas) counts.set(meta.source, (counts.get(meta.source) ?? 0) + 1);
		return counts;
	}, [metas]);

	const filtered = useMemo(() => {
		const q = query.trim().toLowerCase();
		return metas.filter((meta) => {
			if (sourceFilter !== "all" && meta.source !== sourceFilter) return false;
			if (!q) return true;
			return (
				meta.title.toLowerCase().includes(q) ||
				(meta.projectDir ?? "").toLowerCase().includes(q) ||
				meta.source.includes(q)
			);
		});
	}, [metas, query, sourceFilter]);
	const selectable = filtered.filter((meta) => !meta.alreadyImported);

	function toggle(id: string, checked: boolean): void {
		setSelected((prev) => {
			const next = new Set(prev);
			if (checked) next.add(id);
			else next.delete(id);
			return next;
		});
	}

	async function openScan(): Promise<void> {
		setScanOpen(true);
		setScanning(true);
		setPreview(null);
		setSelected(new Set());
		try {
			setMetas(await window.centfox.session.scanExternalSessions());
		} catch (error) {
			showToast({ variant: "error", message: errorMessage(error) });
			setMetas([]);
		} finally {
			setScanning(false);
		}
	}

	async function showPreview(meta: ExternalSessionMeta): Promise<void> {
		setBusy(true);
		try {
			setPreview(await window.centfox.session.previewExternalSession(meta.source, meta.sourcePath, meta.sourceSessionId));
		} catch (error) {
			showToast({ variant: "error", message: errorMessage(error) });
		} finally {
			setBusy(false);
		}
	}

	async function confirmImport(): Promise<void> {
		const items = metas
			.filter((meta) => selected.has(meta.id))
			.map((meta) => ({
				source: meta.source,
				sourcePath: meta.sourcePath,
				sourceSessionId: meta.sourceSessionId,
				...(meta.projectDir ? { projectDir: meta.projectDir } : {}),
			}));
		if (items.length === 0) return;
		setBusy(true);
		try {
			const result = await window.centfox.session.importExternalSessions(items);
			showToast({
				variant: result.failedCount > 0 ? "error" : "success",
				message: t("sessionTransferImported", {
					imported: result.importedCount,
					duplicate: result.duplicateCount,
					failed: result.failedCount,
				}),
				durationMs: 8000,
			});
			setSelected(new Set());
			setPreview(null);
			setMetas(await window.centfox.session.scanExternalSessions());
		} catch (error) {
			showToast({ variant: "error", message: errorMessage(error) });
		} finally {
			setBusy(false);
		}
	}

	async function openExport(): Promise<void> {
		setExportOpen(true);
		setBusy(true);
		try {
			const projects = await window.centfox.session.listProjects();
			const lists = await Promise.all(
				projects.slice(0, 30).map((project) =>
					window.centfox.session.listSessions(project.cwd).catch(() => [] as DesktopSessionHistoryInfo[]),
				),
			);
			setOwnSessions(lists.flat().sort((a, b) => b.modifiedAt - a.modifiedAt).slice(0, 100));
		} catch (error) {
			showToast({ variant: "error", message: errorMessage(error) });
			setOwnSessions([]);
		} finally {
			setBusy(false);
		}
	}

	async function exportOne(session: DesktopSessionHistoryInfo, format: SessionExportFormat): Promise<void> {
		setBusy(true);
		try {
			const result = await window.centfox.session.exportSession(session.path, format);
			if (result) {
				showToast({
					variant: "success",
					message: t("sessionTransferExported", { count: result.messageCount, path: result.path }),
					durationMs: 8000,
				});
			}
		} catch (error) {
			showToast({ variant: "error", message: errorMessage(error) });
		} finally {
			setBusy(false);
		}
	}

	async function importFile(): Promise<void> {
		setBusy(true);
		try {
			const result = await window.centfox.session.importSessionPackage(conflict);
			if (result) {
				showToast({
					variant: result.failedCount > 0 ? "error" : "success",
					message: t("sessionTransferImported", {
						imported: result.importedCount,
						duplicate: result.duplicateCount,
						failed: result.failedCount,
					}),
					durationMs: 8000,
				});
			}
		} catch (error) {
			showToast({ variant: "error", message: errorMessage(error) });
		} finally {
			setBusy(false);
		}
	}

	async function exportPackage(): Promise<void> {
		if (exportSelected.size === 0) return;
		setBusy(true);
		try {
			const result = await window.centfox.session.exportSessionPackage([...exportSelected]);
			if (result) {
				showToast({
					variant: "success",
					message: t("sessionTransferPackageExported", {
						sessions: result.sessionCount,
						count: result.messageCount,
						path: result.path,
					}),
					durationMs: 8000,
				});
			}
		} catch (error) {
			showToast({ variant: "error", message: errorMessage(error) });
		} finally {
			setBusy(false);
		}
	}

	function sourceLabel(source: ExternalSessionSource): string {
		switch (source) {
			case "claude-code":
				return t("sessionTransferSourceClaude");
			case "codex":
				return t("sessionTransferSourceCodex");
			case "gemini-cli":
				return t("sessionTransferSourceGemini");
			case "opencode":
				return t("sessionTransferSourceOpenCode");
			case "openclaw":
				return t("sessionTransferSourceOpenClaw");
		}
	}

	function errorMessage(error: unknown): string {
		return t("sessionTransferFailed", { message: error instanceof Error ? error.message : String(error) });
	}

	return (
		<SettingSection
			section={SETTINGS_SECTION["storage-session-transfer"]}
			title={t("section_storage-session-transfer")}
			description={t("sessionTransferDescription")}
		>
			<SettingRow title={t("sessionTransferExternal")} description={t("sessionTransferExternalHint")} border={false}>
				<Button variant="outline" size="sm" onClick={() => void openScan()} disabled={busy}>
					<span className="icon-[solar--import-linear] h-3.5 w-3.5" aria-hidden="true" />
					{t("sessionTransferScan")}
				</Button>
			</SettingRow>
			<SettingRow title={t("sessionTransferOwn")} description={t("sessionTransferOwnHint")} border={false}>
				<div className="flex items-center gap-2">
					<Button variant="outline" size="sm" onClick={() => void openExport()} disabled={busy}>
						<span className="icon-[solar--export-linear] h-3.5 w-3.5" aria-hidden="true" />
						{t("sessionTransferExport")}
					</Button>
					<label className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
						{t("sessionTransferConflict")}
						<select
							value={conflict}
							onChange={(event) => setConflict(event.currentTarget.value as SessionImportConflictStrategy)}
							className="rounded-md border border-border/60 bg-card/40 px-1.5 py-1 text-[12px] text-foreground"
							aria-label={t("sessionTransferConflict")}
						>
							<option value="skip">{t("sessionTransferConflictSkip")}</option>
							<option value="copy">{t("sessionTransferConflictCopy")}</option>
						</select>
					</label>
					<Button variant="outline" size="sm" onClick={() => void importFile()} disabled={busy}>
						<span className="icon-[solar--import-linear] h-3.5 w-3.5" aria-hidden="true" />
						{t("sessionTransferImportFile")}
					</Button>
				</div>
			</SettingRow>

			<Dialog open={scanOpen} onOpenChange={(next) => !busy && setScanOpen(next)}>
				<DialogContent className="max-h-[min(90vh,760px)] overflow-y-auto sm:max-w-[640px] rounded-2xl p-6 gap-4 border border-border/60 bg-popover shadow-2xl">
					<DialogHeader className="gap-1 pr-6 text-left">
						<DialogTitle className="text-base font-semibold tracking-tight text-foreground">
							{t("sessionTransferScanTitle")}
						</DialogTitle>
						<DialogDescription className="text-xs text-muted-foreground leading-normal">
							{t("sessionTransferScanHint")}
						</DialogDescription>
					</DialogHeader>
					<Input
						value={query}
						onChange={(event) => setQuery(event.currentTarget.value)}
						placeholder={t("sessionTransferSearchPlaceholder")}
						aria-label={t("sessionTransferSearchPlaceholder")}
					/>
					<div className="flex flex-wrap gap-1.5" role="group" aria-label={t("sessionTransferSourceFilter")}>
						{(["all", "claude-code", "codex", "gemini-cli", "opencode", "openclaw"] as const).map((source) => {
							const count = source === "all" ? metas.length : (sourceCounts.get(source) ?? 0);
							const active = sourceFilter === source;
							return (
								<button
									key={source}
									type="button"
									aria-pressed={active}
									onClick={() => setSourceFilter(source)}
									className={`rounded-full px-2.5 py-1 text-[12px] transition-colors ${
										active
											? "bg-primary/10 text-primary ring-1 ring-inset ring-primary/30"
											: "bg-accent/60 text-muted-foreground hover:bg-accent"
									}`}
								>
									{source === "all" ? t("sessionTransferSourceAll") : sourceLabel(source)} ({count})
								</button>
							);
						})}
					</div>
					{scanning ? (
						<p className="py-6 text-center text-[13px] text-muted-foreground">{t("sessionTransferScanning")}</p>
					) : filtered.length === 0 ? (
						<p className="py-6 text-center text-[13px] text-muted-foreground">{t("sessionTransferEmpty")}</p>
					) : (
						<div className="space-y-1">
							<label className="flex cursor-pointer items-center gap-2 px-1 py-1 text-[13px] font-medium">
								<input
									type="checkbox"
									className="accent-primary"
									checked={selectable.length > 0 && selectable.every((meta) => selected.has(meta.id))}
									onChange={(event) =>
										setSelected(event.currentTarget.checked ? new Set(selectable.map((m) => m.id)) : new Set())
									}
								/>
								{t("sessionTransferSelectAll", { count: selectable.length })}
							</label>
							{filtered.map((meta) => (
								<div
									key={meta.id}
									className="flex items-center gap-2 rounded-lg px-1 py-1.5 text-[13px] hover:bg-accent/40"
								>
									<input
										type="checkbox"
										className="accent-primary"
										aria-label={meta.title}
										checked={selected.has(meta.id)}
										disabled={meta.alreadyImported}
										onChange={(event) => toggle(meta.id, event.currentTarget.checked)}
									/>
									<span className="min-w-0 flex-1">
										<span className="block truncate" title={meta.title}>
											{meta.title}
										</span>
										<span className="block truncate text-[11px] text-muted-foreground">
											{sourceLabel(meta.source)}
											{" · "}
											{t("sessionTransferMessages", { count: meta.messageCount })}
											{" · "}
											{new Date(meta.updatedAt).toLocaleDateString()}
											{meta.projectDir ? ` · ${meta.projectDir}` : ""}
											{meta.alreadyImported ? ` · ${t("sessionTransferAlreadyImported")}` : ""}
										</span>
									</span>
									<Button variant="ghost" size="sm" onClick={() => void showPreview(meta)} disabled={busy}>
										{t("sessionTransferPreview")}
									</Button>
								</div>
							))}
						</div>
					)}
					{preview && (
						<div className="space-y-2 rounded-xl border border-border/50 bg-card/40 px-3.5 py-3">
							<p className="truncate text-[13px] font-medium" title={preview.meta.title}>
								{preview.meta.title}
							</p>
							{preview.messages.map((message, index) => (
								<p key={`${message.timestamp}-${index}`} className="text-[12px] leading-relaxed text-muted-foreground">
									<span className="font-medium text-foreground">
										{t(
											message.role === "user"
												? "sessionTransferRoleUser"
												: message.role === "assistant"
													? "sessionTransferRoleAssistant"
													: "sessionTransferRoleTool",
										)}
										：
									</span>
									{message.text}
								</p>
							))}
							{preview.truncated && (
								<p className="text-[11px] text-muted-foreground">{t("sessionTransferPreviewTruncated")}</p>
							)}
						</div>
					)}
					<div className="flex justify-end gap-2">
						<Button variant="outline" size="sm" onClick={() => setScanOpen(false)} disabled={busy}>
							{t("sessionTransferCancel")}
						</Button>
						<Button
							variant="primary"
							size="sm"
							onClick={() => void confirmImport()}
							disabled={busy || scanning || selected.size === 0}
						>
							{t("sessionTransferImportConfirm", { count: selected.size })}
						</Button>
					</div>
				</DialogContent>
			</Dialog>

			<Dialog open={exportOpen} onOpenChange={(next) => !busy && setExportOpen(next)}>
				<DialogContent className="max-h-[min(90vh,760px)] overflow-y-auto sm:max-w-[640px] rounded-2xl p-6 gap-4 border border-border/60 bg-popover shadow-2xl">
					<DialogHeader className="gap-1 pr-6 text-left">
						<DialogTitle className="text-base font-semibold tracking-tight text-foreground">
							{t("sessionTransferExportTitle")}
						</DialogTitle>
						<DialogDescription className="text-xs text-muted-foreground leading-normal">
							{t("sessionTransferExportHint")}
						</DialogDescription>
					</DialogHeader>
					{ownSessions.length === 0 ? (
						<p className="py-6 text-center text-[13px] text-muted-foreground">
							{busy ? t("sessionTransferScanning") : t("sessionTransferOwnEmpty")}
						</p>
					) : (
						<div className="space-y-1">
							<label className="flex cursor-pointer items-center gap-2 px-1 py-1 text-[13px] font-medium">
								<input
									type="checkbox"
									className="accent-primary"
									checked={ownSessions.length > 0 && ownSessions.every((session) => exportSelected.has(session.path))}
									onChange={(event) =>
										setExportSelected(
											event.currentTarget.checked ? new Set(ownSessions.map((session) => session.path)) : new Set(),
										)
									}
								/>
								{t("sessionTransferSelectAll", { count: ownSessions.length })}
							</label>
							{ownSessions.map((session) => (
								<div
									key={session.path}
									className="flex items-center gap-2 rounded-lg px-1 py-1.5 text-[13px] hover:bg-accent/40"
								>
									<input
										type="checkbox"
										className="accent-primary"
										aria-label={session.name ?? session.firstMessage}
										checked={exportSelected.has(session.path)}
										onChange={(event) => {
											const checked = event.currentTarget.checked;
											setExportSelected((prev) => {
												const next = new Set(prev);
												if (checked) next.add(session.path);
												else next.delete(session.path);
												return next;
											});
										}}
									/>
									<span className="min-w-0 flex-1">
										<span className="block truncate" title={session.name ?? session.firstMessage}>
											{session.name ?? session.firstMessage}
										</span>
										<span className="block truncate text-[11px] text-muted-foreground">
											{new Date(session.modifiedAt).toLocaleDateString()}
											{session.cwd ? ` · ${session.cwd}` : ""}
										</span>
									</span>
									<Button variant="outline" size="sm" onClick={() => void exportOne(session, "markdown")} disabled={busy}>
										Markdown
									</Button>
									<Button variant="outline" size="sm" onClick={() => void exportOne(session, "json")} disabled={busy}>
										JSON
									</Button>
								</div>
							))}
						</div>
					)}
					<div className="flex justify-end gap-2">
						<Button variant="outline" size="sm" onClick={() => setExportOpen(false)} disabled={busy}>
							{t("sessionTransferCancel")}
						</Button>
						<Button
							variant="primary"
							size="sm"
							onClick={() => void exportPackage()}
							disabled={busy || exportSelected.size === 0}
						>
							{t("sessionTransferExportPackage", { count: exportSelected.size })}
						</Button>
					</div>
				</DialogContent>
			</Dialog>
		</SettingSection>
	);
}
