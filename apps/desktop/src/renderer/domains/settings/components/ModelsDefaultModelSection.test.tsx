// @vitest-environment jsdom
/**
 * 默认模型选择器：与输入栏同源，并把「按模型记忆」的思考档位一起带上——
 * 在设置里选过档位，新会话发消息时就按这个档位走。
 */
import { Provider, createStore } from "jotai";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { reasoningByModelAtom } from "@shared/store/atoms";
import type { ModelsSettingsModel } from "./useModelsSettingsModel";

vi.mock("react-i18next", () => ({
	useTranslation: () => ({
		t: (key: string, params?: Record<string, string>) =>
			params ? `${key}:${Object.values(params).join(":")}` : key,		i18n: { exists: () => true },
	}),
}));
vi.mock("@centfox-org/theme-ui/settings", () => ({
	SettingSection: ({ children }: { children: React.ReactNode }) => <section>{children}</section>,
	SettingRow: ({ children, description }: { children: React.ReactNode; description: string }) => (
		<div>
			{description}
			{children}
		</div>
	),
}));

// 宿主渲染的 ModelSelect 在测试里换成两个按钮：一个改模型，一个改思考档位。
vi.mock("@shared/components/ModelSelect", () => ({
	ModelSelect: ({
		value,
		onChange,
		reasoning,
		clearLabel,
	}: {
		value: string | null;
		onChange: (key: string | null) => void;
		reasoning?: { value?: string; onChange: (level: string) => void };
		clearLabel?: string;
	}) => (
		<div>
			<span data-testid="value">{value ?? "null"}</span>
			<span data-testid="reasoning">{reasoning?.value ?? "unset"}</span>
			<button type="button" onClick={() => onChange("openai/gpt-5")}>
				pick
			</button>
			<button type="button" onClick={() => onChange(null)}>
				{clearLabel}
			</button>
			<button type="button" onClick={() => reasoning?.onChange("high")}>
				set-high
			</button>
		</div>
	),
}));

const { ModelsDefaultModelSection } = await import("./ModelsDefaultModelSection.js");

function model(
	overrides: {
		defaultModel?: string;
		onChangeDefaultModel?: (key: string | null) => Promise<void>;
		providers?: Record<string, unknown>;
	} = {},
) {
	return {
		config: {
			defaultModel: overrides.defaultModel,
			providers: overrides.providers ?? {},
		} as unknown as ModelsSettingsModel["config"],
		onChangeDefaultModel: overrides.onChangeDefaultModel ?? vi.fn(async () => {}),
	} as unknown as ModelsSettingsModel;
}

describe("默认模型选择器", () => {
	it("选中模型后写回默认模型", async () => {
		const onChangeDefaultModel = vi.fn(async () => {});
		render(<ModelsDefaultModelSection model={model({ onChangeDefaultModel })} />);

		await userEvent.click(screen.getByRole("button", { name: "pick" }));
		expect(onChangeDefaultModel).toHaveBeenCalledWith("openai/gpt-5");
	}, 20_000);

	it("当前没有默认模型时显示未设置，清空会写回 null", async () => {
		const onChangeDefaultModel = vi.fn(async () => {});
		render(<ModelsDefaultModelSection model={model({ onChangeDefaultModel })} />);

		expect(screen.getByTestId("value").textContent).toBe("null");
		await userEvent.click(screen.getByRole("button", { name: "defaultModelSection.followSession" }));
		expect(onChangeDefaultModel).toHaveBeenCalledWith(null);
	}, 20_000);

	it("思考档位取自「按模型记忆」的那份，改它写回同一份记忆", async () => {
		const store = createStore();
		store.set(reasoningByModelAtom, { "openai/gpt-5": "low" });
		render(
			<Provider store={store}>
				<ModelsDefaultModelSection model={model({ defaultModel: "openai/gpt-5" })} />
			</Provider>,
		);

		expect(screen.getByTestId("reasoning").textContent).toBe("low");
		await userEvent.click(screen.getByRole("button", { name: "set-high" }));
		expect(store.get(reasoningByModelAtom)).toEqual({ "openai/gpt-5": "high" });
	}, 20_000);

	it("默认模型不可用时警告并可一键切换到可用模型", async () => {
		const onChangeDefaultModel = vi.fn(async () => {});
		render(
			<ModelsDefaultModelSection
				model={model({
					defaultModel: "aicentos/claude-haiku-4-5",
					onChangeDefaultModel,
					providers: {
						aicentos: {
							displayName: "Aicentos",
							models: [{ id: "claude-fable-5.1" }, { id: "claude-haiku-4-5", disabled: true }],
						},
					},
				})}
			/>,
		);
		expect(screen.getByText("defaultModelSection.unavailable.model-disabled:Aicentos:claude-haiku-4-5")).toBeTruthy();
		await userEvent.click(
			screen.getByRole("button", { name: "defaultModelSection.switchToAvailable:aicentos/claude-fable-5.1" }),
		);
		expect(onChangeDefaultModel).toHaveBeenCalledWith("aicentos/claude-fable-5.1");
	}, 20_000);

	it("previews the recently used catalog model when no conversation is open", async () => {
		const { SELECTED_MODEL_STORAGE_KEY } = await import("@shared/store/atoms");
		localStorage.setItem(SELECTED_MODEL_STORAGE_KEY, "local/second");
		try {
			const model = {
				config: { providers: { local: { models: [{ id: "first" }, { id: "second" }] } } },
				onChangeDefaultModel: vi.fn(),
			} as unknown as ModelsSettingsModel;
			render(<ModelsDefaultModelSection model={model} />);
			expect(screen.getByText("defaultModelSection.followingModel:local/second")).toBeDefined();
		} finally {
			localStorage.removeItem(SELECTED_MODEL_STORAGE_KEY);
		}
	});

	it("shows the fallback reason with both the removed and replacement models", () => {
		const model = {
			config: {
				providers: { local: { models: [{ id: "first" }] } },
				defaultModel: "local/removed",
			},
			onChangeDefaultModel: vi.fn(),
		} as unknown as ModelsSettingsModel;
		render(<ModelsDefaultModelSection model={model} />);
		expect(screen.getByText("defaultModelSection.fallback:local/removed:local/first")).toBeDefined();
	});

	it("explains how to get a model when the catalog is empty", () => {
		const model = {
			config: { providers: {} },
			onChangeDefaultModel: vi.fn(),
		} as unknown as ModelsSettingsModel;
		render(<ModelsDefaultModelSection model={model} />);
		expect(screen.getByText("defaultModelSection.noModels")).toBeDefined();
	});
});
