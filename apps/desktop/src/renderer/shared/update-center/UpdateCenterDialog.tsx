import type { OfficialPluginEntry } from "@preload/api";
import { Button } from "@shared/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@shared/components/ui/dialog";
import {
	officialPluginCatalogAtom,
	updateCenterOpenAtom,
	updaterRestartDialogOpenAtom,
	updaterStateAtom,
} from "@shared/store/atoms";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { summarizeUpdates } from "./update-summary";
import { isOfficialPluginSourceEnabled } from "./useUpdateCenterWatcher";

/**
 * 统一更新中心：客户端版本与官方插件更新一处汇总。
 * 客户端下载/重启仍走现有更新对话框；插件更新走官方源既有安装流程
 * （下载校验 → 授权 → 启用 → 重载），与能力页官方源区块一致。
 */
export function UpdateCenterDialog(): JSX.Element {
	const { t, i18n } = useTranslation("common");
	const zh = i18n?.language?.startsWith("zh") ?? true;
	const [open, setOpen] = useAtom(updateCenterOpenAtom);
	const updater = useAtomValue(updaterStateAtom);
	const catalog = useAtomValue(officialPluginCatalogAtom);
	const setCatalog = useSetAtom(officialPluginCatalogAtom);
	const openRestartDialog = useSetAtom(updaterRestartDialogOpenAtom);
	const [checking, setChecking] = useState(false);
	const [loadFailed, setLoadFailed] = useState(false);
	const [busyId, setBusyId] = useState<string | null>(null);
	const [updatingAll, setUpdatingAll] = useState(false);

	const summary = summarizeUpdates(updater, catalog);

	const refreshCatalog = useCallback(
		async (force: boolean) => {
			if (!isOfficialPluginSourceEnabled()) return;
			try {
				setCatalog(await window.centfox.abilities.listOfficialPlugins(force));
				setLoadFailed(false);
			} catch {
				setLoadFailed(true);
			}
		},
		[setCatalog],
	);

	// 打开时补一次强制刷新，角标快照可能已过期。
	useEffect(() => {
		if (open) void refreshCatalog(true);
	}, [open, refreshCatalog]);

	const checkAll = async () => {
		setChecking(true);
		try {
			await Promise.allSettled([window.centfox.updater.check(), refreshCatalog(true)]);
		} finally {
			setChecking(false);
		}
	};

	const installOne = async (plugin: OfficialPluginEntry) => {
		await window.centfox.abilities.installOfficialPlugin(plugin.id);
		await window.centfox.plugins.grantPermissions(plugin.id, plugin.permissions);
		await window.centfox.plugins.setEnabled(plugin.id, true);
		await window.centfox.plugins.reload(plugin.id);
	};

	const updatePlugin = async (plugin: OfficialPluginEntry) => {
		setBusyId(plugin.id);
		try {
			await installOne(plugin);
			await refreshCatalog(true);
		} catch {
			setLoadFailed(true);
		} finally {
			setBusyId(null);
		}
	};

	const updateAllPlugins = async () => {
		setUpdatingAll(true);
		try {
			for (const plugin of summary.pluginUpdates) {
				setBusyId(plugin.id);
				await installOne(plugin);
			}
			await refreshCatalog(true);
		} catch {
			setLoadFailed(true);
		} finally {
			setBusyId(null);
			setUpdatingAll(false);
		}
	};

	const clientStatus = (() => {
		switch (updater.phase) {
			case "checking":
				return t("updateCenter.clientChecking");
			case "available":
				return t("updateCenter.clientAvailable", { version: updater.latestVersion ?? "" });
			case "downloading":
				return t("updateCenter.clientDownloading", {
					version: updater.latestVersion ?? "",
					pct: Math.min(100, Math.max(0, Math.round((updater.progress ?? 0) * 100))),
				});
			case "ready":
				return t("updateCenter.clientReady", { version: updater.latestVersion ?? "" });
			case "error":
				return updater.latestVersion ? t("updateCenter.clientError") : t("updateCenter.clientUpToDate");
			default:
				return t("updateCenter.clientUpToDate");
		}
	})();

	return (
		<Dialog open={open} onOpenChange={setOpen}>
			<DialogContent className="sm:max-w-[520px]">
				<DialogTitle className="text-[15px] font-semibold">{t("updateCenter.title")}</DialogTitle>
				<DialogDescription className="text-[13px]">{t("updateCenter.subtitle")}</DialogDescription>

				<div className="flex flex-col gap-3">
					<section className="rounded-xl border border-border/50 bg-card/40 px-3.5 py-3">
						<div className="flex items-center gap-3">
							<span aria-hidden className="icon-[solar--download-linear] h-5 w-5 shrink-0 text-primary" />
							<div className="min-w-0 flex-1">
								<p className="text-[13px] font-medium text-foreground">{t("updateCenter.client")}</p>
								<p className="truncate text-[11px] text-muted-foreground">
									{t("updateCenter.currentVersion", { version: updater.currentVersion || "—" })} ·{" "}
									{clientStatus}
								</p>
							</div>
							{summary.clientUpdate ? (
								<Button
									type="button"
									size="sm"
									onClick={() => {
										setOpen(false);
										openRestartDialog(true);
									}}
								>
									{t("updateCenter.viewClientUpdate")}
								</Button>
							) : null}
						</div>
					</section>

					<section className="rounded-xl border border-border/50 bg-card/40 px-3.5 py-3">
						<div className="flex items-center gap-3">
							<span aria-hidden className="icon-[solar--puzzle-linear] h-5 w-5 shrink-0 text-primary" />
							<p className="min-w-0 flex-1 text-[13px] font-medium text-foreground">
								{t("updateCenter.plugins")}
							</p>
							{summary.pluginUpdates.length > 1 ? (
								<Button
									type="button"
									size="sm"
									disabled={updatingAll || checking}
									onClick={() => void updateAllPlugins()}
								>
									{t("updateCenter.updateAllPlugins", { count: summary.pluginUpdates.length })}
								</Button>
							) : null}
						</div>
						{loadFailed ? (
							<p role="alert" className="mt-2 text-[12px] text-destructive">
								{t("updateCenter.loadFailed")}
							</p>
						) : summary.pluginUpdates.length === 0 ? (
							<p className="mt-2 text-[12px] text-muted-foreground">{t("updateCenter.pluginsUpToDate")}</p>
						) : (
							<ul className="mt-2 flex flex-col gap-2">
								{summary.pluginUpdates.map((plugin) => (
									<li key={plugin.id} className="flex items-center gap-2 text-[12px]">
										<span className="min-w-0 flex-1 truncate text-foreground">
											{zh ? plugin.name.zh : plugin.name.en}
											<span className="ml-2 text-muted-foreground">
												{t("updateCenter.installedToLatest", {
													installed: plugin.installedVersion ?? "—",
													latest: plugin.latest.version,
												})}
											</span>
										</span>
										<Button
											type="button"
											size="sm"
											variant="secondary"
											disabled={busyId === plugin.id || updatingAll}
											onClick={() => void updatePlugin(plugin)}
										>
											{busyId === plugin.id
												? t("updateCenter.pluginUpdating")
												: t("updateCenter.pluginUpdate")}
										</Button>
									</li>
								))}
							</ul>
						)}
					</section>

					<div className="flex justify-end gap-2">
						<Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
							{t("updateCenter.close")}
						</Button>
						<Button type="button" variant="outline" size="sm" disabled={checking} onClick={() => void checkAll()}>
							{checking ? t("updateCenter.checking") : t("updateCenter.checkAll")}
						</Button>
					</div>
				</div>
			</DialogContent>
		</Dialog>
	);
}
