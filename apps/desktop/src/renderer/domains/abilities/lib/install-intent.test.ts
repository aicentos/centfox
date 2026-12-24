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
	});

	it("目录加载完仍找不到先强制刷新一次，刷新后仍没有才报找不到", () => {
		// pump-shape 回归：新发布技能不在本地旧缓存里时不能直接清掉安装意图。
		expect(resolveInstallIntent({ install: true, loading: false, item: null })).toEqual({ kind: "refresh" });
		expect(resolveInstallIntent({ install: true, loading: false, item: null, refreshAttempted: true })).toEqual({
			kind: "not-found",
		});
		// 刷新进行中（loading 含 refreshing）继续等，不重复触发。
		expect(resolveInstallIntent({ install: true, loading: true, item: null, refreshAttempted: true })).toEqual({
			kind: "wait",
		});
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
