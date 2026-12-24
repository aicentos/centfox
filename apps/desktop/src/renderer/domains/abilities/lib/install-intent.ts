import type { AbilityItem } from "../types";

/**
 * 官网安装深链（centfox://marketplace/<type>/<slug>?install=1）落到能力页后的判定。
 * 深链只表达意图：真正安装必须先经用户在确认弹窗里点头（权限清单摆在弹窗里）。
 */
export type InstallIntentDecision =
	| { kind: "none" }
	/** 目录还没加载完，先别判定「找不到」。 */
	| { kind: "wait" }
	/** 目录已加载但没有该条目：先强制刷新一次市场再判定，防新发布条目被旧缓存遮住。 */
	| { kind: "refresh" }
	| { kind: "not-found" }
	| { kind: "already-installed"; item: AbilityItem }
	| { kind: "readonly"; item: AbilityItem }
	| { kind: "confirm"; item: AbilityItem; members: AbilityItem[] };

export function resolveInstallIntent(input: {
	install: boolean;
	/** 本地态或市场目录任一还在加载/刷新：条目可能还没合并进来，不能判定找不到。 */
	loading: boolean;
	item: AbilityItem | null;
	/** 已为这次意图强制刷新过市场：刷新后仍没有才是真找不到。 */
	refreshAttempted?: boolean;
}): InstallIntentDecision {
	if (!input.install) return { kind: "none" };
	if (!input.item) {
		if (input.loading) return { kind: "wait" };
		return input.refreshAttempted ? { kind: "not-found" } : { kind: "refresh" };
	}
	const { item } = input;
	if (item.readonly) return { kind: "readonly", item };
	if (item.type === "bundle") {
		const members = item.memberItems.filter((member) => !member.installed && !member.readonly);
		if (members.length === 0) return { kind: "already-installed", item };
		return { kind: "confirm", item, members };
	}
	if (item.installed && !item.needsUpdate) return { kind: "already-installed", item };
	return { kind: "confirm", item, members: [] };
}
