import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CENTFOX_HOME_ENV } from "@centfox/action-rpc";
import { codingAgentSessionShardPath } from "@centfox/coding-agent/bootstrap";
import type { RuntimeHost } from "@centfox/runtime-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rememberWorktreeSession, resetWorktreeStateCache } from "../worktrees/worktree-state.js";
import { DesktopConversationService } from "./desktop-conversation-service.js";

vi.mock("../logger.js", () => ({
	getAppLogger: () => ({
		debug: () => undefined,
		error: () => undefined,
		info: () => undefined,
		warn: () => undefined,
	}),
}));

vi.mock("../app-monitor/app-monitor-service.js", () => ({
	monitorRuntimeSession: () => undefined,
}));

vi.mock("../ipc/fs.js", () => ({
	allowProjectRoot: () => undefined,
	DEFAULT_CONVERSATION_CWD: "C:/centfox/conversation",
	DEFAULT_CONVERSATION_SESSION_DIR: "C:/centfox/conversation/.centfox/sessions",
	DEFAULT_IM_CONVERSATION_CWD: "C:/centfox/im",
	DEFAULT_IM_CONVERSATION_SESSION_DIR: "C:/centfox/im/.centfox/sessions",
	KB_PROCESSING_CWD: "C:/centfox/knowledge",
	KB_PROCESSING_SESSION_DIR: "C:/centfox/knowledge/.centfox/sessions",
	readDesktopConfig: async () => ({
		defaultAgentMode: "work",
		defaultExecutionMode: "sandbox",
		experimental: {},
	}),
}));

vi.mock("../plugins/plugin-catalog.js", () => ({
	pluginAgentContributionService: {
		buildRuntimeConfig: () => undefined,
	},
}));

vi.mock("../runtime.js", () => ({
	getSharedRuntime: () => {
		throw new Error("Unexpected shared runtime access in unit test");
	},
}));

vi.mock("../sandbox/capability.js", () => ({
	assertSandboxAvailableForMode: async () => undefined,
}));

/**
 * 会话记录按运行目录分片存放，worktree 会话（ADR-0172）的记录在 worktree 那一片；
 * 侧边栏按项目列会话，项目的列表必须把它名下 worktree 的会话也带上。
 */

let scratch = "";
let previousHome: string | undefined;

beforeEach(async () => {
	scratch = await mkdtemp(join(tmpdir(), "centfox-worktree-list-"));
	previousHome = process.env[CENTFOX_HOME_ENV];
	process.env[CENTFOX_HOME_ENV] = join(scratch, "home");
	resetWorktreeStateCache();
});

afterEach(async () => {
	if (previousHome === undefined) delete process.env[CENTFOX_HOME_ENV];
	else process.env[CENTFOX_HOME_ENV] = previousHome;
	resetWorktreeStateCache();
	await rm(scratch, { recursive: true, force: true });
});

describe("listing a project's sessions", () => {
	it("includes the sessions that ran in the project's worktrees, newest first", async () => {
		const project = join(scratch, "widgets");
		const worktree = join(scratch, "home", "worktrees", "widgets-1", "centfox-fix-login");
		const elsewhere = join(scratch, "home", "worktrees", "other-1", "centfox-x");
		rememberWorktreeSession(worktree, project);
		rememberWorktreeSession(elsewhere, join(scratch, "other"));
		const shards: Record<
			string,
			{ id: string; path: string; cwd: string; firstMessage: string; modifiedAt: number }[]
		> = {
			[project]: [{ id: "here", path: "/s/here", cwd: project, firstMessage: "here", modifiedAt: 1 }],
			[worktree]: [{ id: "wt", path: "/s/wt", cwd: worktree, firstMessage: "fix login", modifiedAt: 2 }],
			[elsewhere]: [{ id: "other", path: "/s/other", cwd: elsewhere, firstMessage: "other", modifiedAt: 3 }],
		};
		// 和真的会话目录表一样：只认得启动时登记的项目；别的目录要显式给出分片才列得出来。
		const runtime = {
			listSessions: async (cwd: string, sessionDir?: string) =>
				sessionDir === undefined
					? cwd === project
						? shards[project]
						: []
					: sessionDir === codingAgentSessionShardPath(cwd)
						? (shards[cwd] ?? [])
						: [],
			resolveSessionAccess: async () => ({ readHistory: true, resume: true, rename: true, delete: true }),
		} as unknown as RuntimeHost;

		const listed = await new DesktopConversationService(runtime).listSessions(project);

		expect(listed.map((session) => session.id)).toEqual(["wt", "here"]);
	});
});
