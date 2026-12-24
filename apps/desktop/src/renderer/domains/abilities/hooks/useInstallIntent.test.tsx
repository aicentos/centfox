// @vitest-environment jsdom

import { confirmDialogAtom } from "@shared/store/atoms";
import { renderHook } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import type { AbilitiesModel, AbilityItem } from "../types";
import { useInstallIntent } from "./useInstallIntent";

vi.mock("react-i18next", () => ({
	useTranslation: () => ({ t: (key: string) => key }),
}));

const DETAIL_ID = "github:centfox-official:skill:pump-shape";
const pumpShape = {
	id: DETAIL_ID,
	slug: "pump-shape",
	type: "skill",
	title: "Pump",
	version: "19.2.0",
	installed: false,
	readonly: false,
	needsUpdate: false,
} as AbilityItem;

function model(overrides: Partial<AbilitiesModel>): AbilitiesModel {
	return {
		loading: false,
		refreshing: false,
		findById: () => null,
		install: vi.fn(),
		installBundleMembers: vi.fn(),
		refresh: vi.fn(),
		...overrides,
	} as AbilitiesModel;
}

function setup(initial: AbilitiesModel) {
	const store = createStore();
	const onConsumed = vi.fn();
	const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}>{children}</Provider>;
	const view = renderHook(
		({ current }: { current: AbilitiesModel }) =>
			useInstallIntent({ model: current, detailId: DETAIL_ID, install: true, onConsumed }),
		{ initialProps: { current: initial }, wrapper },
	);
	return { store, onConsumed, view };
}

describe("useInstallIntent", () => {
	it("本地态先就绪、市场目录还在刷新时不误判找不到，条目合并进来后弹确认", () => {
		// pump-shape 回归：model.loading 只等本地态，市场条目后台合并；
		// 旧实现此时判定 not-found 并清掉意图，安装弹窗永远不弹。
		const { store, onConsumed, view } = setup(model({ loading: false, refreshing: true }));
		expect(store.get(confirmDialogAtom)).toBeNull();
		expect(onConsumed).not.toHaveBeenCalled();

		view.rerender({ current: model({ refreshing: false, findById: () => pumpShape }) });
		expect(store.get(confirmDialogAtom)?.title).toBe("installIntent.title");
		expect(onConsumed).not.toHaveBeenCalled();
	});

	it("目录里没有该条目时先强制刷新一次，刷新后出现则弹确认", () => {
		const refresh = vi.fn();
		const { store, onConsumed, view } = setup(model({ refresh }));
		expect(refresh).toHaveBeenCalledTimes(1);
		expect(onConsumed).not.toHaveBeenCalled();

		view.rerender({ current: model({ refresh, refreshing: true }) });
		expect(refresh).toHaveBeenCalledTimes(1);

		view.rerender({ current: model({ refresh, findById: () => pumpShape }) });
		expect(store.get(confirmDialogAtom)?.title).toBe("installIntent.title");
	});

	it("刷新后仍没有才提示找不到并清掉意图", () => {
		const refresh = vi.fn();
		const { store, onConsumed, view } = setup(model({ refresh }));
		view.rerender({ current: model({ refresh, refreshing: true }) });
		view.rerender({ current: model({ refresh }) });
		expect(store.get(confirmDialogAtom)).toBeNull();
		expect(onConsumed).toHaveBeenCalledTimes(1);
	});
});
