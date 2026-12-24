import { confirmDialogAtom } from "@shared/store/atoms";
import { showToast } from "@shared/store/toast-atoms";
import { useSetAtom } from "jotai";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { resolveInstallIntent } from "../lib/install-intent";
import { PLUGIN_PERMISSION_LABEL_KEYS } from "../lib/plugin-permission-labels";
import type { AbilitiesModel, AbilityItem } from "../types";

/**
 * 官网「在 Centfox 中安装」深链意图：详情打开后弹确认（插件把声明权限逐条摆出来），
 * 用户确认才调用既有安装流程；取消/已装/找不到都清掉 URL 意图，不重复弹。
 */
export function useInstallIntent(input: {
	model: AbilitiesModel;
	detailId: string | undefined;
	install: boolean;
	/** 意图处理完（确认/取消/已装/找不到）后清掉 URL 上的 install 参数。 */
	onConsumed: () => void;
}): void {
	const { model, detailId, install, onConsumed } = input;
	const { t } = useTranslation("abilities");
	const setConfirm = useSetAtom(confirmDialogAtom);
	const handledRef = useRef<string | null>(null);
	const refreshAttemptedRef = useRef<string | null>(null);
	const item = detailId ? model.findById(detailId) : null;
	// model.loading 只等本地安装态，市场目录在后台合并（useAbilityData 首屏策略）：
	// 只看 loading 会在市场条目合并进来前误判「找不到」并清掉意图，弹窗永远不弹。
	// refreshing 覆盖市场加载/刷新全程，两者任一未完都先等。
	const loading = model.loading || model.refreshing;
	const { install: installItem, installBundleMembers, refresh } = model;

	useEffect(() => {
		if (!install || !detailId) {
			handledRef.current = null;
			refreshAttemptedRef.current = null;
			return;
		}
		if (handledRef.current === detailId) return;
		const decision = resolveInstallIntent({
			install,
			loading,
			item,
			refreshAttempted: refreshAttemptedRef.current === detailId,
		});
		if (decision.kind === "wait" || decision.kind === "none") return;
		if (decision.kind === "refresh") {
			// 目录里没有（多半是新发布条目、本地还是旧缓存）：强制刷新一次再判定。
			refreshAttemptedRef.current = detailId;
			refresh();
			return;
		}
		handledRef.current = detailId;

		if (decision.kind === "not-found") {
			showToast({ variant: "error", message: t("installIntent.notFound") });
			onConsumed();
			return;
		}
		if (decision.kind === "already-installed" || decision.kind === "readonly") {
			showToast({
				variant: "info",
				message: t(
					decision.kind === "already-installed" ? "installIntent.alreadyInstalled" : "installIntent.readonly",
					{ name: decision.item.title },
				),
			});
			onConsumed();
			return;
		}

		const { item: target, members } = decision;
		const lines: string[] = [
			t("installIntent.body", {
				name: target.title,
				type: t(`type.${target.type}`),
				version: target.version,
			}),
		];
		const permissionLines = (entry: AbilityItem): string[] =>
			entry.type === "plugin"
				? entry.permissions.map((permission) => {
						const key = PLUGIN_PERMISSION_LABEL_KEYS[permission];
						return `· ${key ? t(key) : permission}`;
					})
				: [];
		if (target.type === "bundle") {
			lines.push(t("installIntent.members", { names: members.map((member) => member.title).join("、") }));
			for (const member of members) lines.push(...permissionLines(member));
		} else {
			const permissions = permissionLines(target);
			lines.push(
				permissions.length > 0 ? t("installIntent.permissions") : t("installIntent.noPermissions"),
				...permissions,
			);
		}
		setConfirm({
			title: t(target.installed ? "installIntent.updateTitle" : "installIntent.title", { name: target.title }),
			message: lines.join("\n"),
			confirmLabel: t(target.installed ? "actions.update" : "installIntent.confirm"),
			cancelLabel: t("actions.cancel"),
			onConfirm: () => {
				onConsumed();
				if (target.type === "bundle") installBundleMembers(target, members);
				else installItem(target);
			},
			onCancel: onConsumed,
		});
	}, [install, detailId, loading, item, setConfirm, t, installItem, installBundleMembers, refresh, onConsumed]);
}
