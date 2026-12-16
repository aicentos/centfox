import type { OfficialPluginCatalog, OfficialPluginEntry } from "@preload/api";
import { useCallback, useEffect, useMemo, useState } from "react";

/** 官方源开关的 localStorage 约定（来源管理弹窗、首页专区与 file-preview 推荐条共用）。 */
export const OFFICIAL_PLUGIN_SOURCE_ENABLED_KEY = "centfox.officialPluginSource.enabled";

export function isOfficialPluginSourceEnabled(): boolean {
	try {
		return localStorage.getItem(OFFICIAL_PLUGIN_SOURCE_ENABLED_KEY) !== "false";
	} catch {
		return true;
	}
}

export interface UseOfficialPluginsResult {
	catalog: OfficialPluginCatalog | null;
	/** 目录加载或安装失败（已有缓存目录时仍保留展示）。 */
	loadFailed: boolean;
	/** 正在安装/更新/回滚的插件 id。 */
	busyId: string | null;
	/** 强制刷新目录（检查更新）。 */
	reload: () => Promise<void>;
	/** 一键安装/更新（version 缺省 latest，传历史版本即回滚）；失败返回 false。 */
	install: (plugin: OfficialPluginEntry, version?: string) => Promise<boolean>;
	/** 依次更新全部可更新插件；任一失败返回 false。 */
	updateAll: () => Promise<boolean>;
	updatable: OfficialPluginEntry[];
}

/**
 * 官方可选插件源（centfox-plugins）的共享状态：缓存优先展示、后台强制刷新，
 * 安装走主进程 official-plugin-source 服务（多源下载 + SHA-256 校验）后
 * 授权、启用并重载。来源管理弹窗与能力市场首页专区共用，避免两套逻辑漂移。
 */
export function useOfficialPlugins(enabled: boolean): UseOfficialPluginsResult {
	const [catalog, setCatalog] = useState<OfficialPluginCatalog | null>(null);
	const [loadFailed, setLoadFailed] = useState(false);
	const [busyId, setBusyId] = useState<string | null>(null);

	const load = useCallback(async (force = false) => {
		const api = window.centfox?.abilities;
		if (!api?.listOfficialPlugins) return;
		try {
			setCatalog(await api.listOfficialPlugins(force));
			setLoadFailed(false);
		} catch {
			setLoadFailed(true);
		}
	}, []);

	// 先展示缓存目录，后台强制刷新，避免打开页面/弹窗等网络。
	useEffect(() => {
		if (!enabled) return;
		let cancelled = false;
		void (async () => {
			try {
				const cached = await window.centfox?.abilities?.listOfficialPlugins(false, true);
				if (!cancelled && cached && cached.plugins.length > 0) setCatalog(cached);
			} catch {
				// 无缓存时直接走后台刷新。
			}
			if (!cancelled) await load(true);
		})();
		return () => {
			cancelled = true;
		};
	}, [enabled, load]);

	const installOne = useCallback(async (plugin: OfficialPluginEntry, version?: string) => {
		await window.centfox.abilities.installOfficialPlugin(plugin.id, version);
		await window.centfox.plugins.grantPermissions(plugin.id, plugin.permissions);
		await window.centfox.plugins.setEnabled(plugin.id, true);
		await window.centfox.plugins.reload(plugin.id);
	}, []);

	const install = useCallback(
		async (plugin: OfficialPluginEntry, version?: string): Promise<boolean> => {
			setBusyId(plugin.id);
			try {
				await installOne(plugin, version);
				await load(true);
				return true;
			} catch {
				setLoadFailed(true);
				return false;
			} finally {
				setBusyId(null);
			}
		},
		[installOne, load],
	);

	const updatable = useMemo(() => catalog?.plugins.filter((plugin) => plugin.updateAvailable) ?? [], [catalog]);

	const updateAll = useCallback(async (): Promise<boolean> => {
		try {
			for (const plugin of updatable) {
				setBusyId(plugin.id);
				await installOne(plugin);
			}
			await load(true);
			return true;
		} catch {
			setLoadFailed(true);
			return false;
		} finally {
			setBusyId(null);
		}
	}, [updatable, installOne, load]);

	const reload = useCallback(() => load(true), [load]);

	return { catalog, loadFailed, busyId, reload, install, updateAll, updatable };
}
