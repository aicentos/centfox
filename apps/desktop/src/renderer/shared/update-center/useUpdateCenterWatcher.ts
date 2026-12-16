import { officialPluginCatalogAtom } from "@shared/store/atoms";
import { useSetAtom } from "jotai";
import { useEffect } from "react";

/** 与官方插件源区块共用的启停约定（见 abilities/OfficialPluginSourceSection）。 */
export const OFFICIAL_PLUGIN_SOURCE_ENABLED_KEY = "centfox.officialPluginSource.enabled";

/** 启动后让出首屏再后台查插件更新，避免和启动争资源（与 Aicentos 预挂载同节奏）。 */
const INITIAL_DELAY_MS = 2_500;
/** 长驻会话的周期复查；目录本身有主进程缓存，频率保持克制。 */
const RECHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

export function isOfficialPluginSourceEnabled(): boolean {
	try {
		return localStorage.getItem(OFFICIAL_PLUGIN_SOURCE_ENABLED_KEY) !== "false";
	} catch {
		return true;
	}
}

/**
 * 更新中心角标的插件侧数据源：挂在根布局，启动延迟后先读缓存目录、
 * 再强制刷新一次，之后每 6 小时复查。官方源被用户关掉时不查、不占角标。
 */
export function useUpdateCenterWatcher(): void {
	const setCatalog = useSetAtom(officialPluginCatalogAtom);

	useEffect(() => {
		if (!isOfficialPluginSourceEnabled()) return;
		let cancelled = false;
		const refresh = async (force: boolean) => {
			try {
				const catalog = await window.centfox.abilities.listOfficialPlugins(force, !force);
				if (!cancelled && (force || catalog.plugins.length > 0)) setCatalog(catalog);
			} catch {
				// 后台检查失败静默：角标保持上次结果，打开更新中心可手动重试。
			}
		};
		const initial = window.setTimeout(() => {
			void refresh(false).then(() => refresh(true));
		}, INITIAL_DELAY_MS);
		const interval = window.setInterval(() => void refresh(true), RECHECK_INTERVAL_MS);
		return () => {
			cancelled = true;
			window.clearTimeout(initial);
			window.clearInterval(interval);
		};
	}, [setCatalog]);
}
