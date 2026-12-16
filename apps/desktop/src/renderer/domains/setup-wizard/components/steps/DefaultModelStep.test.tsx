/**
 * @vitest-environment jsdom
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ModelsConfigData } from "@preload/api";
import { DefaultModelStep } from "./DefaultModelStep";

vi.mock("react-i18next", () => ({
	useTranslation: () => ({ t: (key: string) => key }),
}));

const set = vi.fn(async () => undefined);
const get = vi.fn(async (): Promise<ModelsConfigData> => ({
	providers: {
		"aicentos-claude-1": {
			displayName: "Aicentos Claude",
			templateId: "aicentos-claude",
			models: [{ id: "claude-sonnet-4-5" }, { id: "claude-haiku-4-5" }],
		},
	},
}));

beforeEach(() => {
	vi.clearAllMocks();
	Object.defineProperty(window, "centfox", {
		configurable: true,
		value: { models: { get, set } },
	});
});

describe("DefaultModelStep", () => {
	it("列出导入模型并推荐 Sonnet，点选写回 defaultModel", async () => {
		render(<DefaultModelStep />);
		const sonnet = await screen.findByRole("radio", { name: /claude-sonnet-4-5/ });
		expect(sonnet.getAttribute("aria-checked")).toBe("true");

		fireEvent.click(screen.getByRole("radio", { name: /claude-haiku-4-5/ }));
		await waitFor(() =>
			expect(set).toHaveBeenCalledWith(
				expect.objectContaining({ defaultModel: "aicentos-claude-1/claude-haiku-4-5" }),
			),
		);
	});

	it("无模型时给出空态引导", async () => {
		get.mockResolvedValueOnce({ providers: {} });
		render(<DefaultModelStep />);
		expect(await screen.findByText("setupWizard.defaultModel.empty")).toBeTruthy();
	});
});
