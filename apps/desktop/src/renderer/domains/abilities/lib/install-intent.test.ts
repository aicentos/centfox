import { describe, expect, it } from "vitest";
import type { AbilityItem } from "../types";
import { resolveInstallIntent } from "./install-intent";

function item(overrides: Partial<AbilityItem> & { type: AbilityItem["type"] }): AbilityItem {
	return {
		id: `github:centfox-official:${overrides.type}:demo`,
		slug: "demo",
		title: "Demo",
		installed: false,
		readonly: false,
		needsUpdate: false,
		...overrides,
	} as AbilityItem;
}

describe("resolveInstallIntent", () => {
	it("无 install 意图不动作；加载中找不到先等", () => {
		expect(resolveInstallIntent({ install: false, loading: false, item: null })).toEqual({ kind: "none" });
		expect(resolveInstallIntent({ install: true, loading: true, item: null })).toEqual({ kind: "wait" });
		expect(resolveInstallIntent({ install: true, loading: false, item: null })).toEqual({ kind: "not-found" });
	});

	it("未装条目进确认；已装且无更新只提示；有更新可确认更新", () => {
		expect(resolveInstallIntent({ install: true, loading: false, item: item({ type: "skill" }) }).kind).toBe(
			"confirm",
		);
		expect(
			resolveInstallIntent({ install: true, loading: false, item: item({ type: "plugin", installed: true }) }).kind,
		).toBe("already-installed");
		expect(
			resolveInstallIntent({
				install: true,
				loading: false,
				item: item({ type: "plugin", installed: true, needsUpdate: true }),
			}).kind,
		).toBe("confirm");
		expect(
			resolveInstallIntent({ install: true, loading: false, item: item({ type: "skill", readonly: true }) }).kind,
		).toBe("readonly");
	});

	it("组合包只确认未装成员；全装完算已安装", () => {
		const member = item({ type: "skill", slug: "a" });
		const installedMember = item({ type: "plugin", slug: "b", installed: true });
		const bundle = item({ type: "bundle", memberItems: [member, installedMember] } as Partial<AbilityItem> & {
			type: "bundle";
		});
		const decision = resolveInstallIntent({ install: true, loading: false, item: bundle });
		expect(decision.kind).toBe("confirm");
		if (decision.kind === "confirm") expect(decision.members).toEqual([member]);
		const done = item({ type: "bundle", memberItems: [installedMember] } as Partial<AbilityItem> & {
			type: "bundle";
		});
		expect(resolveInstallIntent({ install: true, loading: false, item: done }).kind).toBe("already-installed");
	});
});
