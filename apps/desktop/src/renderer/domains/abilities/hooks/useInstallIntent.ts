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
	const item = detailId ? model.findById(detailId) : null;
	const loading = model.loading;
	const { install: installItem, installBundleMembers } = model;

	useEffect(() => {
		if (!install || !detailId) {
			handledRef.current = null;
			return;
		}
		if (handledRef.current === detailId) return;
		const decision = resolveInstallIntent({ install, loading, item });
		if (decision.kind === "wait" || decision.kind === "none") return;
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
	}, [install, detailId, loading, item, setConfirm, t, installItem, installBundleMembers, onConsumed]);
}
