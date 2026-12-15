import type { OfficialPluginCatalog, OfficialPluginEntry } from "@preload/api";
import { Button, Switch } from "@centfox-org/ui";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

/** 官方源开关与推荐条共用的 localStorage 约定（见 file-preview/preview-registry）。 */
const ENABLED_KEY = "centfox.officialPluginSource.enabled";

/**
 * 官方可选插件源（centfox-plugins）区块：启停、已装/最新版本、
 * 一键更新与历史版本回滚。数据来自主进程三渠道 catalog（jsDelivr/raw/GitHub API）。
 */
export function OfficialPluginSourceSection(): JSX.Element {
	const { t, i18n } = useTranslation(["abilities", "common"]);
	const zh = i18n?.language?.startsWith("zh") ?? true;
	const [enabled, setEnabled] = useState(() => {
		try {
			return localStorage.getItem(ENABLED_KEY) !== "false";
		} catch {
			return true;
		}
	});
	const [catalog, setCatalog] = useState<OfficialPluginCatalog | null>(null);
	const [loadFailed, setLoadFailed] = useState(false);
	const [busyId, setBusyId] = useState<string | null>(null);
	const [rollbackVersion, setRollbackVersion] = useState<Record<string, string>>({});

	const load = useCallback(async (force = false) => {
		try {
			setCatalog(await window.centfox.abilities.listOfficialPlugins(force));
			setLoadFailed(false);
		} catch {
			setLoadFailed(true);
		}
	}, []);

	useEffect(() => {
		if (enabled) void load();
	}, [enabled, load]);

	const toggle = (next: boolean) => {
		setEnabled(next);
		try {
			localStorage.setItem(ENABLED_KEY, String(next));
		} catch {
			// 持久化失败不阻塞本次启停。
		}
	};

	const install = async (plugin: OfficialPluginEntry, version?: string) => {
		setBusyId(plugin.id);
		try {
			await window.centfox.abilities.installOfficialPlugin(plugin.id, version);
			await window.centfox.plugins.grantPermissions(plugin.id, plugin.permissions);
			await window.centfox.plugins.setEnabled(plugin.id, true);
			await window.centfox.plugins.reload(plugin.id);
			await load(true);
		} catch {
			setLoadFailed(true);
		} finally {
			setBusyId(null);
		}
	};

	return (
		<div className="rounded-xl border border-border/50 bg-card/30 px-3 py-3">
			<div className="flex items-center gap-2">
				<span className="icon-[solar--puzzle-linear] h-4 w-4 shrink-0 text-muted-foreground" />
				<div className="min-w-0 flex-1">
					<p className="text-[13px] font-medium">{t("abilities:sources.official.title")}</p>
					<p className="truncate text-[11px] text-muted-foreground/70">
						{t("abilities:sources.official.description")}
					</p>
				</div>
				<Switch size="sm" checked={enabled} onCheckedChange={toggle} aria-label={t("abilities:sources.official.toggle")} />
			</div>
			{enabled && loadFailed ? (
				<p className="mt-2 text-[11px] text-destructive">{t("abilities:sources.official.loadFailed")}</p>
			) : null}
			{enabled && catalog ? (
				<div className="mt-2 flex flex-col gap-2">
					{catalog.plugins.map((plugin) => {
						const busy = busyId === plugin.id;
						const history = plugin.versions.filter((v) => v.version !== plugin.installedVersion);
						return (
							<div key={plugin.id} className="flex flex-wrap items-center gap-2 text-[12px]">
								<span className="min-w-0 flex-1 truncate">
									{zh ? plugin.name.zh : plugin.name.en}
									<span className="ml-2 text-muted-foreground/70">
										{plugin.installedVersion
											? t("abilities:sources.official.installed", {
													installed: plugin.installedVersion,
													latest: plugin.latest.version,
												})
											: t("abilities:sources.official.notInstalled", { latest: plugin.latest.version })}
									</span>
								</span>
								{plugin.updateAvailable ? (
									<Button type="button" size="sm" disabled={busy} onClick={() => void install(plugin)}>
										{t("abilities:sources.official.update")}
									</Button>
								) : !plugin.installedVersion ? (
									<Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => void install(plugin)}>
										{t("abilities:sources.official.install")}
									</Button>
								) : null}
								{plugin.installedVersion && history.length > 0 ? (
									<>
										<select
											className="h-7 rounded-md border border-border/60 bg-transparent px-1 text-[11px]"
											aria-label={t("abilities:sources.official.rollbackVersion")}
											value={rollbackVersion[plugin.id] ?? history[0].version}
											onChange={(event) =>
												setRollbackVersion((prev) => ({ ...prev, [plugin.id]: event.target.value }))
											}
										>
											{history.map((v) => (
												<option key={v.version} value={v.version}>
													v{v.version}
												</option>
											))}
										</select>
										<Button
											type="button"
											size="sm"
											variant="ghost"
											disabled={busy}
											onClick={() => void install(plugin, rollbackVersion[plugin.id] ?? history[0].version)}
										>
											{t("abilities:sources.official.rollback")}
										</Button>
									</>
								) : null}
							</div>
						);
					})}
					{catalog.stale ? (
						<p className="text-[11px] text-muted-foreground/70">{t("abilities:sources.official.stale")}</p>
					) : null}
				</div>
			) : null}
		</div>
	);
}
