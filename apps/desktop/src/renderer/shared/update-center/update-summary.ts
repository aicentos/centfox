import type { OfficialPluginCatalog, OfficialPluginEntry, UpdaterState } from "@preload/api";

/**
 * 统一更新中心的汇总纯逻辑：把桌面客户端更新状态与官方插件源目录
 * 折算成一份角标计数与待更新清单。下载/安装仍走各自现有机制，
 * 这里不发起任何请求。
 */

export interface UpdateSummary {
	/** 客户端有可装/下载中/待重启的版本（error 且拿到版本号也算需要处理）。 */
	readonly clientUpdate: boolean;
	readonly pluginUpdates: readonly OfficialPluginEntry[];
	/** 角标总数：客户端 1 + 待更新插件数。 */
	readonly total: number;
}

export function summarizeUpdates(
	updater: UpdaterState,
	catalog: OfficialPluginCatalog | null | undefined,
): UpdateSummary {
	const clientUpdate =
		updater.phase === "available" ||
		updater.phase === "downloading" ||
		updater.phase === "ready" ||
		(updater.phase === "error" && Boolean(updater.latestVersion));
	const pluginUpdates = (catalog?.plugins ?? []).filter((plugin) => plugin.updateAvailable);
	return {
		clientUpdate,
		pluginUpdates,
		total: (clientUpdate ? 1 : 0) + pluginUpdates.length,
	};
}
