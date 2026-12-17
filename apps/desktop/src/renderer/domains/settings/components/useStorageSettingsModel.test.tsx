// @vitest-environment jsdom
import type { StorageScan } from "@preload/api";
import { confirmDialogAtom, sessionsMapAtom } from "@shared/store/atoms";
import { act, renderHook, waitFor } from "@testing-library/react";
import { getDefaultStore } from "jotai";
import { beforeEach, describe, expect, it, vi } from "vitest";

const translation = vi.hoisted(() => ({
	i18n: { language: "en" },
	t: (key: string) => key,
}));

vi.mock("react-i18next", () => ({ useTranslation: () => translation }));
vi.mock("@tanstack/react-router", () => ({
	useNavigate: () => vi.fn(),
	useSearch: () => ({}),
}));
vi.mock("@domains/project/hooks/useProjects", () => ({
	useProjectActions: () => ({
		deleteSession: async (_cwd: string, path: string) => {
			done.push(`delete session ${path}`);
		},
		loadSessions: async () => undefined,
		removeProject: vi.fn(async () => undefined),
	}),
}));
vi.mock("@shared/components/ModelSelect", () => ({ useModelOptions: () => ({ options: [] }) }));

const done: string[] = [];
const { useStorageSettingsModel } = await import("./useStorageSettingsModel");

const SCAN: StorageScan = {
	scannedAt: 1,
	home: "/home/.centfox",
	totalBytes: 4096,
	groups: [{ id: "conversations", bytes: 4096 }],
	candidates: [],
	largest: [],
	explorer: {
		totalBytes: 4096,
		owners: [
			{
				path: "conversation/a",
				group: "conversations",
				bytes: 2048,
				lastActiveAt: Date.now() - 86_400_000 * 2,
				sessionPath: "/s/a.jsonl",
				children: [],
			},
			{
				path: "workspace/b",
				group: "projects",
				bytes: 2048,
				lastActiveAt: Date.now() - 86_400_000 * 40,
				children: [],
			},
		],
	},
};

describe("useStorageSettingsModel", () => {
	beforeEach(() => {
		(window as unknown as { centfox: unknown }).centfox = {
			storage: {
				scan: vi.fn(async () => SCAN),
				getLastScan: vi.fn(async () => null),
				clean: vi.fn(async () => ({ freedBytes: 0, trashedBytes: 0, items: [] })),
				trashOwner: vi.fn(async () => null),
			},
			session: { listSessions: vi.fn(async () => []) },
			conversationTags: { forgetConversations: vi.fn(async () => undefined) },
			shell: { showItemInFolder: vi.fn(async () => undefined) },
		};
	});

	it("cleans unneeded worktrees through worktree removal, with their chats, and leftover folders through the cleaner", async () => {
		done.length = 0;
		const worktree = "worktrees/repo-1/centfox-done";
		const leftover = "worktrees/repo-1/centfox-gone";
		const scan: StorageScan = {
			...SCAN,
			groups: [...SCAN.groups, { id: "worktrees", bytes: 0 }],
			candidates: [
				{ id: `worktree:${worktree}`, kind: "worktree", path: worktree, bytes: 300 },
				{ id: `worktree-leftover:${leftover}`, kind: "worktree-leftover", path: leftover, bytes: 200 },
			].map((item) => ({
				...item,
				kind: item.kind as "worktree",
				group: "worktrees" as const,
				lastActiveAt: null,
				tier: "manual" as const,
				disposal: "delete" as const,
				restoreCommand: null,
				evidence: [],
			})),
		};
		const centfox = window as unknown as { centfox: Record<string, Record<string, unknown>> };
		centfox.centfox.storage.scan = async () => scan;
		centfox.centfox.storage.clean = async (ids: string[]) => {
			done.push(`clean ${ids.join(" ")}`);
			return { freedBytes: 200, trashedBytes: 0, items: ids.map((id) => ({ id, ok: true })) };
		};
		centfox.centfox.session.listRunning = async () => [];
		centfox.centfox.worktrees = {
			describeSession: async (path: string) => ({
				worktreePath: path,
				branch: "centfox/done",
				managed: true,
				dirty: false,
				aheadCommits: 0,
				projectCwd: "/work/app",
				applied: null,
			}),
			remove: async (path: string) => {
				done.push(`remove ${path}`);
				return { branchDeleted: true };
			},
		};
		getDefaultStore().set(
			sessionsMapAtom,
			new Map([["/work/app", [{ id: "s", path: "/s/in-worktree.jsonl", cwd: `/home/.centfox/${worktree}`, firstMessage: "x", modifiedAt: 1 }]]]),
		);

		const { result } = renderHook(() => useStorageSettingsModel());
		await waitFor(() =>
			expect(result.current.cleanActions.find((action) => action.id === "worktrees")?.bytes).toBe(500),
		);
		act(() => result.current.onClean());
		await act(async () => getDefaultStore().get(confirmDialogAtom)?.onConfirm(false));

		await waitFor(() =>
			expect(done).toEqual([
				`remove /home/.centfox/${worktree}`,
				"delete session /s/in-worktree.jsonl",
				`clean worktree-leftover:${leftover}`,
			]),
		);
		await waitFor(() => expect(result.current.cleanResult).toBe("storage.cleaned"));
	});

	it("memoizes explorer across unrelated tab and clean-selection updates", async () => {
		const { result } = renderHook(() => useStorageSettingsModel());
		await waitFor(() => expect(result.current.explorer).not.toBeNull());

		const initialExplorer = result.current.explorer;
		expect(initialExplorer?.owners).toHaveLength(2);

		act(() => result.current.onTabChange("content"));
		expect(result.current.explorer).toBe(initialExplorer);

		act(() => result.current.onToggleClean("downloads", false));
		expect(result.current.explorer).toBe(initialExplorer);
	});
});
