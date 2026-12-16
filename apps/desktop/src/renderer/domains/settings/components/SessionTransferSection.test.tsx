// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SessionTransferSection } from "./SessionTransferSection";

vi.mock("react-i18next", () => ({
	useTranslation: () => ({
		t: (key: string, opts?: Record<string, unknown>) =>
			opts ? `${key}:${Object.values(opts).join(",")}` : key,
	}),
}));

const scanExternalSessions = vi.fn();
const previewExternalSession = vi.fn();
const importExternalSessions = vi.fn();
const listProjects = vi.fn();
const listSessions = vi.fn();
const exportSessionPackage = vi.fn();
const importSessionPackage = vi.fn();

const metas = [
	{
		id: "claude-code:c1",
		source: "claude-code",
		sourceSessionId: "c1",
		sourcePath: "/home/u/.claude/projects/p/c1.jsonl",
		title: "Claude 会话",
		projectDir: "/tmp/p",
		createdAt: 1,
		updatedAt: 2,
		messageCount: 3,
		sizeBytes: 100,
		alreadyImported: false,
	},
	{
		id: "opencode:ses_1",
		source: "opencode",
		sourceSessionId: "ses_1",
		sourcePath: "/home/u/.local/share/opencode/opencode.db",
		title: "OpenCode 会话",
		createdAt: 1,
		updatedAt: 3,
		messageCount: 2,
		sizeBytes: 200,
		alreadyImported: true,
	},
];

beforeEach(() => {
	vi.clearAllMocks();
	scanExternalSessions.mockResolvedValue(metas);
	previewExternalSession.mockResolvedValue({
		meta: metas[0],
		messages: [{ role: "user", text: "你好", timestamp: 1 }],
		truncated: false,
	});
	importExternalSessions.mockResolvedValue({ results: [], importedCount: 1, duplicateCount: 0, failedCount: 0 });
	listProjects.mockResolvedValue([{ cwd: "/tmp/p", sessionCount: 1 }]);
	listSessions.mockResolvedValue([
		{ id: "s1", path: "/sessions/s1.conversation.jsonl", cwd: "/tmp/p", name: "我的会话", firstMessage: "hi", modifiedAt: 5 },
	]);
	exportSessionPackage.mockResolvedValue({ path: "/tmp/pkg.json", sessionCount: 1, messageCount: 2 });
	importSessionPackage.mockResolvedValue({ results: [], importedCount: 1, duplicateCount: 0, failedCount: 0 });
	(window as unknown as { centfox: unknown }).centfox = {
		session: {
			scanExternalSessions,
			previewExternalSession,
			importExternalSessions,
			listProjects,
			listSessions,
			exportSession: vi.fn(),
			exportSessionPackage,
			importSessionPackage,
		},
	};
});

describe("SessionTransferSection", () => {
	it("scans, filters by source, previews and imports selected", async () => {
		render(<SessionTransferSection />);
		fireEvent.click(screen.getByRole("button", { name: /sessionTransferScan/ }));
		await waitFor(() => expect(screen.getByText("Claude 会话")).toBeTruthy());
		expect(screen.getByText("OpenCode 会话")).toBeTruthy();

		// 按来源筛选后只剩 Claude。
		fireEvent.click(screen.getByRole("button", { name: /sessionTransferSourceClaude/ }));
		expect(screen.queryByText("OpenCode 会话")).toBeNull();

		fireEvent.click(screen.getByRole("button", { name: "sessionTransferPreview" }));
		await waitFor(() => expect(screen.getByText(/你好/)).toBeTruthy());
		expect(previewExternalSession).toHaveBeenCalledWith(
			"claude-code",
			"/home/u/.claude/projects/p/c1.jsonl",
			"c1",
		);

		fireEvent.click(screen.getByLabelText("Claude 会话"));
		fireEvent.click(screen.getByText("sessionTransferImportConfirm:1"));
		await waitFor(() => expect(importExternalSessions).toHaveBeenCalledTimes(1));
		expect(importExternalSessions).toHaveBeenCalledWith([
			{
				source: "claude-code",
				sourcePath: "/home/u/.claude/projects/p/c1.jsonl",
				sourceSessionId: "c1",
				projectDir: "/tmp/p",
			},
		]);
	});

	it("exports selected own sessions as a package", async () => {
		render(<SessionTransferSection />);
		fireEvent.click(screen.getByRole("button", { name: /sessionTransferExport$/ }));
		await waitFor(() => expect(screen.getByText("我的会话")).toBeTruthy());
		fireEvent.click(screen.getByLabelText("我的会话"));
		fireEvent.click(screen.getByText("sessionTransferExportPackage:1"));
		await waitFor(() => expect(exportSessionPackage).toHaveBeenCalledWith(["/sessions/s1.conversation.jsonl"]));
	});
});
