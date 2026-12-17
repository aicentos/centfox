// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProviderConfigTransferSection } from "./ProviderConfigTransferSection";

vi.mock("react-i18next", () => ({
	useTranslation: () => ({
		t: (key: string, opts?: Record<string, unknown>) =>
			opts ? `${key}:${Object.values(opts).join(",")}` : key,
	}),
}));

const exportProviderConfig = vi.fn();
const previewProviderConfigImport = vi.fn();
const applyProviderConfigImport = vi.fn();

const config = {
	providers: {
		"aicentos-claude": { displayName: "Aicentos Claude", baseUrl: "https://aicentos.com", source: "template" as const },
		relay: { displayName: "My Relay", baseUrl: "https://relay.example.com/v1" },
		magpie: { displayName: "Magpie", source: "magpie" as const },
	},
};

beforeEach(() => {
	vi.clearAllMocks();
	exportProviderConfig.mockResolvedValue({ path: "/tmp/x.json", count: 2, includesApiKeys: false });
	(window as unknown as { centfox: unknown }).centfox = {
		models: {
			exportProviderConfig,
			previewProviderConfigImport,
			applyProviderConfigImport,
			get: vi.fn().mockResolvedValue(config),
		},
	};
});

describe("ProviderConfigTransferSection export", () => {
	it("默认全选（不含遗留 magpie 条目）、默认不含 Key，勾选含 Key 才出现强提示", async () => {
		render(<ProviderConfigTransferSection config={config} />);
		fireEvent.click(screen.getByRole("button", { name: "providerTransferExport" }));

		expect(screen.getByText("Aicentos Claude")).toBeTruthy();
		expect(screen.getByText("My Relay")).toBeTruthy();
		expect(screen.queryByText("Magpie")).toBeNull();
		expect(screen.queryByText("providerTransferIncludeApiKeysWarning")).toBeNull();

		fireEvent.click(screen.getByText("providerTransferIncludeApiKeys"));
		expect(screen.getByText("providerTransferIncludeApiKeysWarning")).toBeTruthy();
		fireEvent.click(screen.getByText("providerTransferIncludeApiKeys"));

		fireEvent.click(screen.getByText("providerTransferExportConfirm:2"));
		await waitFor(() => expect(exportProviderConfig).toHaveBeenCalledTimes(1));
		expect(exportProviderConfig).toHaveBeenCalledWith({
			providerIds: expect.arrayContaining(["aicentos-claude", "relay"]),
			includeApiKeys: false,
		});
	});

	it("取消勾选后只导出所选", async () => {
		render(<ProviderConfigTransferSection config={config} />);
		fireEvent.click(screen.getByRole("button", { name: "providerTransferExport" }));
		fireEvent.click(screen.getByText("My Relay"));
		fireEvent.click(screen.getByText("providerTransferExportConfirm:1"));
		await waitFor(() => expect(exportProviderConfig).toHaveBeenCalledTimes(1));
		expect(exportProviderConfig).toHaveBeenCalledWith({ providerIds: ["aicentos-claude"], includeApiKeys: false });
	});
});

describe("ProviderConfigTransferSection import", () => {
	it("预览可勾选，确认后按 token 落盘", async () => {
		previewProviderConfigImport.mockResolvedValue({
			ok: true,
			token: "tok-1",
			fileName: "centfox-providers.json",
			includesApiKeys: false,
			entries: [
				{ id: "relay", displayName: "My Relay", modelCount: 3, hasApiKey: false, conflicts: true },
				{ id: "fresh", displayName: "Fresh", modelCount: 1, hasApiKey: false, conflicts: false },
			],
		});
		applyProviderConfigImport.mockResolvedValue({
			imported: [{ id: "relay-imported", displayName: "My Relay（导入）", renamed: true, hasApiKey: false }],
		});
		render(<ProviderConfigTransferSection config={config} />);
		fireEvent.click(screen.getByRole("button", { name: "providerTransferImport" }));

		await screen.findByText("Fresh");
		expect(screen.getByText(/providerTransferConflict/)).toBeTruthy();
		fireEvent.click(screen.getByText("Fresh"));
		fireEvent.click(screen.getByText("providerTransferImportConfirm:1"));

		await waitFor(() => expect(applyProviderConfigImport).toHaveBeenCalledTimes(1));
		expect(applyProviderConfigImport).toHaveBeenCalledWith({
			token: "tok-1",
			providerIds: ["relay"],
			importedNameSuffix: "providerTransferImportedNameSuffix",
		});
	});

	it("畸形文件报错人话（走 i18n 错误键），不打开预览", async () => {
		previewProviderConfigImport.mockResolvedValue({ ok: false, code: "wrong-format" });
		render(<ProviderConfigTransferSection config={config} />);
		fireEvent.click(screen.getByRole("button", { name: "providerTransferImport" }));
		await waitFor(() => expect(previewProviderConfigImport).toHaveBeenCalledTimes(1));
		expect(screen.queryByText("providerTransferImportTitle")).toBeNull();
	});
});
