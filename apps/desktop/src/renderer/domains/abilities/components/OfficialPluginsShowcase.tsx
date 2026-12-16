import type { OfficialPluginEntry } from "@preload/api";
import { Button } from "@centfox-org/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { isOfficialPluginSourceEnabled, useOfficialPlugins } from "../hooks/useOfficialPlugins";

/** 卡片上最多展示的格式数，超出折叠为 +N。 */
const MAX_FORMAT_CHIPS = 8;

function OfficialPluginCard({
	plugin,
	zh,
	busy,
	onInstall,
}: {
	plugin: OfficialPluginEntry;
	zh: boolean;
	busy: boolean;
	onInstall: (plugin: OfficialPluginEntry) => void;
}): JSX.Element {
	const { t } = useTranslation(["abilities", "common"]);
	const formats = plugin.capabilities.extensions;
	const shownFormats = formats.slice(0, MAX_FORMAT_CHIPS);
	const hiddenFormats = formats.length - shownFormats.length;
	const description = zh ? plugin.description.zh : plugin.description.en;
	return (
		<div className="flex flex-col gap-2 rounded-xl border border-border/50 bg-card/40 px-3.5 py-3">
			<div className="flex items-start gap-2.5">
				<span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
					<span className="icon-[solar--puzzle-linear] h-4.5 w-4.5" />
				</span>
				<div className="min-w-0 flex-1">
					<p className="flex flex-wrap items-center gap-1.5 text-[13px] font-semibold leading-tight">
						<span className="truncate">{zh ? plugin.name.zh : plugin.name.en}</span>
						<span className="shrink-0 rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-medium text-primary">
							{t("abilities:sources.official.badge")}
						</span>
						{plugin.updateAvailable ? (
							<span className="shrink-0 rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-medium text-primary-foreground">
								{t("abilities:sources.official.newVersion", { version: plugin.latest.version })}
							</span>
						) : null}
					</p>
					{description ? (
						<p className="mt-1 line-clamp-2 text-[12px] leading-snug text-muted-foreground/80">{description}</p>
					) : null}
				</div>
			</div>
			{shownFormats.length > 0 ? (
				<div className="flex flex-wrap items-center gap-1" aria-label={t("abilities:sources.official.formats")}>
					{shownFormats.map((format) => (
						<span
							key={format}
							className="rounded-md bg-muted/70 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground"
						>
							.{format}
						</span>
					))}
					{hiddenFormats > 0 ? (
						<span className="rounded-md bg-muted/70 px-1.5 py-0.5 text-[10px] text-muted-foreground">
							+{hiddenFormats}
						</span>
					) : null}
				</div>
			) : null}
			<div className="mt-auto flex items-center gap-2 pt-0.5">
				<span className="min-w-0 flex-1 truncate text-[11px] text-muted-foreground/70">
					{plugin.installedVersion
						? t("abilities:sources.official.installed", {
								installed: plugin.installedVersion,
								latest: plugin.latest.version,
							})
						: t("abilities:sources.official.notInstalled", { latest: plugin.latest.version })}
				</span>
				{plugin.updateAvailable ? (
					<Button type="button" size="sm" disabled={busy} onClick={() => onInstall(plugin)}>
						{busy ? t("abilities:sources.official.installing") : t("abilities:sources.official.update")}
					</Button>
				) : plugin.installedVersion ? (
					<Button type="button" size="sm" variant="ghost" disabled>
						<span className="icon-[solar--check-circle-linear] h-3.5 w-3.5" />
						{t("abilities:sources.official.installedBadge")}
					</Button>
				) : (
					<Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => onInstall(plugin)}>
						{busy ? t("abilities:sources.official.installing") : t("abilities:sources.official.install")}
					</Button>
				)}
			</div>
		</div>
	);
}

/**
 * 能力市场首页「官方插件」专区：官方源（centfox-plugins catalog）插件置顶展示，
 * 一键安装/更新。数据与安装复用 useOfficialPlugins（主进程 official-plugin-source
 * 服务，三渠道 catalog + SHA-256 校验）；启停开关在来源管理弹窗，关闭时整区隐藏。
 */
export function OfficialPluginsShowcase(): JSX.Element | null {
	const { t, i18n } = useTranslation(["abilities", "common"]);
	const zh = i18n?.language?.startsWith("zh") ?? true;
	const [enabled] = useState(isOfficialPluginSourceEnabled);
	const { catalog, loadFailed, busyId, reload, install, updatable } = useOfficialPlugins(enabled);

	if (!enabled) return null;
	// 目录确认为空时不占位；加载中/失败时保留专区骨架，避免首页跳动或静默消失。
	if (catalog && catalog.plugins.length === 0) return null;

	return (
		<section aria-label={t("abilities:sources.official.showcaseTitle")} className="flex flex-col gap-2.5">
			<div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
				<h2 className="flex items-center gap-1.5 text-[14px] font-semibold text-foreground">
					<span className="icon-[solar--shield-check-linear] h-4 w-4 text-primary" />
					{t("abilities:sources.official.showcaseTitle")}
				</h2>
				{updatable.length > 0 ? (
					<span className="rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-medium text-primary">
						{t("abilities:sources.official.updateBadge", { count: updatable.length })}
					</span>
				) : null}
				<span className="text-[11px] text-muted-foreground/60">
					{t("abilities:sources.official.showcaseDescription")}
				</span>
			</div>
			{catalog ? (
				<>
					<div className="grid grid-cols-1 gap-2.5 min-[800px]:grid-cols-2">
						{catalog.plugins.map((plugin) => (
							<OfficialPluginCard
								key={plugin.id}
								plugin={plugin}
								zh={zh}
								busy={busyId === plugin.id}
								onInstall={(entry) => void install(entry)}
							/>
						))}
					</div>
					{catalog.stale ? (
						<p className="text-[11px] text-muted-foreground/70">{t("abilities:sources.official.stale")}</p>
					) : null}
					{loadFailed ? (
						<p className="text-[11px] text-destructive">{t("abilities:sources.official.loadFailed")}</p>
					) : null}
				</>
			) : loadFailed ? (
				<div className="flex items-center gap-2 rounded-xl border border-border/50 bg-card/30 px-3.5 py-3">
					<p className="min-w-0 flex-1 text-[12px] text-destructive">
						{t("abilities:sources.official.loadFailed")}
					</p>
					<Button type="button" size="sm" variant="secondary" onClick={() => void reload()}>
						{t("abilities:sources.official.retry")}
					</Button>
				</div>
			) : (
				<div className="flex items-center gap-2 rounded-xl border border-border/50 bg-card/30 px-3.5 py-4 text-muted-foreground/60">
					<span className="icon-[solar--refresh-linear] h-4 w-4 animate-spin" />
					<span className="text-[12px]">{t("abilities:loading")}</span>
				</div>
			)}
		</section>
	);
}
