import type { AbilityItem } from "../types";

/**
 * 官网安装深链（centfox://marketplace/<type>/<slug>?install=1）落到能力页后的判定。
 * 深链只表达意图：真正安装必须先经用户在确认弹窗里点头（权限清单摆在弹窗里）。
 */
export type InstallIntentDecision =
	| { kind: "none" }
	/** 目录还没加载完，先别判定「找不到」。 */
	| { kind: "wait" }
	| { kind: "not-found" }
	| { kind: "already-installed"; item: AbilityItem }
	| { kind: "readonly"; item: AbilityItem }
	| { kind: "confirm"; item: AbilityItem; members: AbilityItem[] };

export function resolveInstallIntent(input: {
	install: boolean;
	loading: boolean;
	item: AbilityItem | null;
}): InstallIntentDecision {
	if (!input.install) return { kind: "none" };
	if (!input.item) return input.loading ? { kind: "wait" } : { kind: "not-found" };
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
