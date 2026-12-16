import { officialPluginCatalogAtom, updateCenterOpenAtom, updaterStateAtom } from "@shared/store/atoms";
import { summarizeUpdates } from "@shared/update-center/update-summary";
import { useAtomValue, useSetAtom } from "jotai";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";

/**
 * 侧栏更新入口覆盖的阶段：客户端发现新版本到下载完成这一段图标常驻；
 * 只有官方插件待更新时以 plugins 阶段出现，同样打开统一更新中心。
 */
export type SidebarUpdatePhase = "available" | "downloading" | "ready" | "error" | "plugins";

export interface SidebarUpdateButtonModel {
	phase: SidebarUpdatePhase;
	label: string;
	/** 下载进度 0–100；只有 downloading 阶段有意义。 */
	percent: number;
	/** 角标总数：客户端 1 + 待更新官方插件数。 */
	badgeCount: number;
	onOpen: () => void;
}

/**
 * 点击一律打开统一更新中心（客户端 + 官方插件汇总），不在侧栏直接动手；
 * 客户端的版本介绍/立即更新/重启在更新中心里再进现有更新对话框。
 */
export function useSidebarUpdateButtonModel(): SidebarUpdateButtonModel | null {
	const { t } = useTranslation("project");
	const state = useAtomValue(updaterStateAtom);
	const catalog = useAtomValue(officialPluginCatalogAtom);
	const openCenter = useSetAtom(updateCenterOpenAtom);
	const version = state.latestVersion ?? "";
	const summary = summarizeUpdates(state, catalog);
	const badgeCount = summary.total;

	const onOpen = useCallback(() => {
		openCenter(true);
	}, [openCenter]);

	switch (state.phase) {
		case "available":
			return {
				phase: "available",
				label: t("update.center", { count: badgeCount }),
				percent: 0,
				badgeCount,
				onOpen,
			};
		case "downloading": {
			// 进度来自 IPC：夹在 0–100 再给进度环，越界值会让圆弧跑到圈外。
			const percent = Math.min(100, Math.max(0, Math.round((state.progress ?? 0) * 100)));
			return {
				phase: "downloading",
				label: t("update.downloading", { version, pct: percent }),
				percent,
				badgeCount,
				onOpen,
			};
		}
		case "ready":
			return { phase: "ready", label: t("update.center", { count: badgeCount }), percent: 100, badgeCount, onOpen };
		case "error":
			// 从没拿到版本号的失败（开发态、首次检查就断网）不往侧栏塞红点，入口仍在更新中心/关于页。
			if (state.latestVersion) {
				return {
					phase: "error",
					label: state.error ?? t("update.checkFailed"),
					percent: 0,
					badgeCount,
					onOpen,
				};
			}
			break;
		default:
			break;
	}
	if (summary.pluginUpdates.length > 0) {
		return { phase: "plugins", label: t("update.center", { count: badgeCount }), percent: 0, badgeCount, onOpen };
	}
	return null;
}
