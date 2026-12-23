import { beforeEach, describe, expect, it, vi } from "vitest";
import { registerQuickPanelIpc } from "./quickpanel.js";

const ipc = vi.hoisted(() => ({
	handlers: new Map<string, (...args: unknown[]) => unknown>(),
}));
const mocks = vi.hoisted(() => ({
	listSessions: vi.fn(async (): Promise<unknown[]> => []),
	whenRetired: vi.fn(async () => undefined),
	showMainWindow: vi.fn(),
}));

vi.mock("electron", () => ({
	ipcMain: {
		handle: (channel: string, handler: (...args: unknown[]) => unknown) => ipc.handlers.set(channel, handler),
		removeHandler: vi.fn(),
	},
}));
vi.mock("../agent-team-retirement/agent-team-retirement-startup.js", () => ({
	whenLegacyAgentDataRetired: mocks.whenRetired,
}));
vi.mock("../runtime.js", () => ({ getSharedRuntime: () => ({ listSessions: mocks.listSessions }) }));
vi.mock("../shortcuts/shortcut-service.js", () => ({
	getDesktopShortcutService: () => ({ getQuickPanelSettings: vi.fn() }),
	syncQuickPanelTrigger: vi.fn(),
}));
vi.mock("../notifications/notification-service.js", () => ({
	NOTIFICATION_NAVIGATE_CHANNEL: "notification:navigate",
}));
vi.mock("../quickpanel-trigger.js", () => ({ stopQuickPanelTrigger: vi.fn() }));
vi.mock("../quickpanel-window.js", () => ({ hideQuickPanelWindow: vi.fn() }));
vi.mock("../window-manager.js", () => ({ getMainWindow: vi.fn(), showMainWindow: mocks.showMainWindow }));
vi.mock("./fs.js", () => ({
	DEFAULT_CONVERSATION_CWD: "C:/default",
	DEFAULT_CONVERSATION_SESSION_DIR: "C:/sessions",
}));

describe("Quick Panel legacy agent data retirement", () => {
	beforeEach(() => {
		ipc.handlers.clear();
		vi.clearAllMocks();
		mocks.showMainWindow.mockReturnValue({ isDestroyed: () => true });
	});

	it("waits for retirement, then lists conversations newest first", async () => {
		const ordinary = {
			id: "ordinary",
			path: "C:/sessions/ordinary.jsonl",
			cwd: "C:/workspace",
			name: "Ordinary",
			firstMessage: "hello",
			lastMessagePreview: "world",
			modifiedAt: 2,
		};
		const older = { ...ordinary, id: "older", path: "C:/sessions/older.jsonl", name: "Older", modifiedAt: 1 };
		mocks.listSessions.mockResolvedValue([older, ordinary]);
		registerQuickPanelIpc();
		const listRecent = ipc.handlers.get("centfox:quickpanel:list-recent");
		if (!listRecent) throw new Error("list-recent handler was not registered");

		await expect(listRecent({}, 8)).resolves.toEqual([
			{
				sessionPath: ordinary.path,
				cwd: ordinary.cwd,
				title: ordinary.name,
				modifiedAt: ordinary.modifiedAt,
				lastMessagePreview: ordinary.lastMessagePreview,
			},
			{
				sessionPath: older.path,
				cwd: older.cwd,
				title: older.name,
				modifiedAt: older.modifiedAt,
				lastMessagePreview: older.lastMessagePreview,
			},
		]);
		expect(mocks.whenRetired).toHaveBeenCalledOnce();
	});

	it("waits for retirement before opening a session", async () => {
		registerQuickPanelIpc();
		const openSession = ipc.handlers.get("centfox:quickpanel:open-session");
		if (!openSession) throw new Error("open-session handler was not registered");

		await openSession({}, { sessionPath: "C:/sessions/chat.jsonl", cwd: "C:/workspace" });
		expect(mocks.whenRetired).toHaveBeenCalledOnce();
		expect(mocks.showMainWindow).toHaveBeenCalledOnce();
	});
});
