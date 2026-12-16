import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ home: "" }));

vi.mock("electron", () => ({
	dialog: { showSaveDialog: vi.fn(), showOpenDialog: vi.fn() },
}));
vi.mock("../../logger.js", () => ({
	getAppLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));
vi.mock("../../config/desktop-config-store.js", () => ({
	get DEFAULT_CONVERSATION_CWD() {
		return join(state.home, "conversation");
	},
	get DEFAULT_CONVERSATION_SESSION_DIR() {
		return join(state.home, "conversation", ".centfox", "sessions");
	},
	readConfigSync: () => ({ projects: [], archivedProjects: [] }),
	updateDesktopConfig: async (update: (c: unknown) => unknown) => update({ projects: [], archivedProjects: [] }),
}));
vi.mock("../session-catalog-roots.js", () => ({
	resolveDesktopRuntimeSessionRoots: () => [
		{ cwd: join(state.home, "conversation"), sessionDir: join(state.home, "conversation", ".centfox", "sessions") },
		{ cwd: join(state.home, "proj"), sessionDir: join(state.home, "agent-sessions") },
	],
}));
vi.mock("@centfox/coding-agent/bootstrap", () => ({
	codingAgentSessionShardPath: (cwd: string) =>
		join(state.home, "agent-sessions", cwd.replace(/^[/\\]/, "").replace(/[/\\:]/g, "-")),
}));

import { SessionTransferService } from "./session-transfer-service.js";

describe("SessionTransferService", () => {
	let root: string;
	let claudeDir: string;
	let codexDir: string;
	let geminiDir: string;
	let openclawDir: string;
	let projDir: string;

	beforeEach(async () => {
		root = await mkdtemp(join(tmpdir(), "centfox-transfer-"));
		state.home = root;
		claudeDir = join(root, "claude-projects");
		codexDir = join(root, "codex-sessions");
		geminiDir = join(root, "gemini-tmp");
		openclawDir = join(root, "openclaw-agents");
		projDir = join(root, "proj");
		await mkdir(join(claudeDir, "-tmp-proj"), { recursive: true });
		await mkdir(join(codexDir, "2026", "12", "02"), { recursive: true });
		await mkdir(join(geminiDir, "proj-slug", "chats"), { recursive: true });
		await mkdir(join(openclawDir, "main", "sessions"), { recursive: true });
		await writeFile(join(geminiDir, "proj-slug", ".project_root"), join(root, "proj"));
		await writeFile(
			join(geminiDir, "proj-slug", "chats", "session-2026-12-03T08-00-gem1.jsonl"),
			[
				JSON.stringify({ sessionId: "gem-1", startTime: "2026-12-03T08:00:00.000Z", kind: "main" }),
				JSON.stringify({
					id: "m1",
					timestamp: "2026-12-03T08:00:01.000Z",
					type: "user",
					content: [{ text: "Gemini 的问题" }],
				}),
				JSON.stringify({
					id: "m2",
					timestamp: "2026-12-03T08:00:02.000Z",
					type: "gemini",
					model: "gemini-2.5-pro",
					content: [{ text: "Gemini 的回答" }],
				}),
			].join("\n"),
		);
		await writeFile(
			join(openclawDir, "main", "sessions", "claw-1.jsonl"),
			[
				JSON.stringify({
					type: "session",
					version: 3,
					id: "claw-1",
					timestamp: "2026-12-04T10:00:00.000Z",
					cwd: join(root, "proj"),
				}),
				JSON.stringify({
					type: "message",
					id: "e1",
					parentId: null,
					timestamp: "2026-12-04T10:00:01.000Z",
					message: { role: "user", content: [{ type: "text", text: "OpenClaw 的问题" }], timestamp: 1 },
				}),
			].join("\n"),
		);
		await mkdir(projDir, { recursive: true });
		await writeFile(
			join(claudeDir, "-tmp-proj", "claude-1.jsonl"),
			[
				JSON.stringify({
					type: "user",
					sessionId: "claude-1",
					cwd: projDir,
					timestamp: "2026-12-01T10:00:00.000Z",
					message: { role: "user", content: "你好，继续昨天的活" },
				}),
				JSON.stringify({
					type: "assistant",
					sessionId: "claude-1",
					cwd: projDir,
					timestamp: "2026-12-01T10:00:30.000Z",
					message: {
						role: "assistant",
						model: "claude-sonnet-4-5",
						content: [{ type: "text", text: "好的，接着来" }],
					},
				}),
			].join("\n"),
		);
		await writeFile(
			join(codexDir, "2026", "12", "02", "rollout-codex-1.jsonl"),
			[
				JSON.stringify({
					timestamp: "2026-12-02T09:00:00.000Z",
					type: "session_meta",
					payload: { id: "codex-1", cwd: join(root, "gone-project") },
				}),
				JSON.stringify({
					timestamp: "2026-12-02T09:00:02.000Z",
					type: "response_item",
					payload: { type: "message", role: "user", content: [{ type: "input_text", text: "旧项目的问题" }] },
				}),
			].join("\n"),
		);
	});

	afterEach(async () => {
		await rm(root, { recursive: true, force: true });
	});

	function service(overrides: Partial<ConstructorParameters<typeof SessionTransferService>[0]> = {}) {
		return new SessionTransferService({
			roots: {
				claudeProjectsDir: claudeDir,
				codexSessionsDir: codexDir,
				geminiTmpDir: geminiDir,
				opencodeDbPath: join(root, "opencode.db"),
				openclawAgentsDirs: [openclawDir],
			},
			ledgerPath: join(root, "session-imports.json"),
			...overrides,
		});
	}

	it("scans all sources with metadata", async () => {
		const metas = await service().scanExternal();
		expect(metas.map((m) => m.source).sort()).toEqual(["claude-code", "codex", "gemini-cli", "openclaw"]);
		expect(metas.find((m) => m.source === "gemini-cli")?.projectDir).toBe(projDir);
		const claude = metas.find((m) => m.source === "claude-code");
		expect(claude).toMatchObject({ title: "你好，继续昨天的活", projectDir: projDir, messageCount: 2 });
		expect(metas.find((m) => m.source === "codex")?.alreadyImported).toBe(false);
	});

	it("imports into the project shard, dedupes on re-import, and previews", async () => {
		const svc = service();
		const metas = await svc.scanExternal();
		const claude = metas.find((m) => m.source === "claude-code") as NonNullable<(typeof metas)[number]>;

		const preview = await svc.previewExternal(claude.source, claude.sourcePath);
		expect(preview.messages.map((m) => m.role)).toEqual(["user", "assistant"]);

		const first = await svc.importExternal([{ source: claude.source, sourcePath: claude.sourcePath }]);
		expect(first.importedCount).toBe(1);
		expect(first.results[0].cwd).toBe(projDir);
		const sessionPath = first.results[0].sessionPath as string;
		const content = await readFile(sessionPath, "utf8");
		expect(content).toContain("centfox.imported-session");
		expect(content).toContain("你好，继续昨天的活");

		const second = await svc.importExternal([{ source: claude.source, sourcePath: claude.sourcePath }]);
		expect(second.duplicateCount).toBe(1);

		const rescanned = await svc.scanExternal();
		expect(rescanned.find((m) => m.source === "claude-code")?.alreadyImported).toBe(true);
	});

	it("falls back to the default conversation when the project dir is gone", async () => {
		const svc = service();
		const metas = await svc.scanExternal();
		const codex = metas.find((m) => m.source === "codex") as NonNullable<(typeof metas)[number]>;
		const result = await svc.importExternal([{ source: codex.source, sourcePath: codex.sourcePath }]);
		expect(result.importedCount).toBe(1);
		expect(result.results[0].cwd).toBe(join(root, "conversation"));
	});

	it("rejects paths outside the scan roots", async () => {
		const svc = service();
		await expect(svc.previewExternal("claude-code", join(root, "outside.jsonl"))).rejects.toThrow();
		const result = await svc.importExternal([{ source: "codex", sourcePath: "/etc/passwd.jsonl" }]);
		expect(result.failedCount).toBe(1);
	});

	it("exports an imported session to markdown/json and re-imports the json", async () => {
		const svc = service({
			chooseSavePath: async (name) => join(root, name),
		});
		const metas = await svc.scanExternal();
		const claude = metas.find((m) => m.source === "claude-code") as NonNullable<(typeof metas)[number]>;
		const imported = await svc.importExternal([{ source: claude.source, sourcePath: claude.sourcePath }]);
		const sessionPath = imported.results[0].sessionPath as string;

		const md = await svc.exportSession(sessionPath, "markdown");
		expect(md?.messageCount).toBe(2);
		expect(await readFile(md?.path as string, "utf8")).toContain("你好，继续昨天的活");

		const json = await svc.exportSession(sessionPath, "json");
		const reimporter = service({ chooseOpenPath: async () => json?.path as string });
		const restored = await reimporter.importSessionFile();
		expect(restored?.messageCount).toBe(2);
		expect(restored?.cwd).toBe(projDir);
	});

	it("exports a batch package and imports it with fingerprint dedupe/conflict", async () => {
		const svc = service({ chooseSavePath: async (name) => join(root, name) });
		const metas = await svc.scanExternal();
		const claude = metas.find((m) => m.source === "claude-code") as NonNullable<(typeof metas)[number]>;
		const gemini = metas.find((m) => m.source === "gemini-cli") as NonNullable<(typeof metas)[number]>;
		const imported = await svc.importExternal([
			{
				source: claude.source,
				sourcePath: claude.sourcePath,
				sourceSessionId: claude.sourceSessionId,
				projectDir: claude.projectDir,
			},
			{
				source: gemini.source,
				sourcePath: gemini.sourcePath,
				sourceSessionId: gemini.sourceSessionId,
				projectDir: gemini.projectDir,
			},
		]);
		expect(imported.importedCount).toBe(2);
		const paths = imported.results.map((r) => r.sessionPath as string);

		const pkg = await svc.exportPackage(paths);
		expect(pkg?.sessionCount).toBe(2);
		expect(pkg?.messageCount).toBe(4);

		// 同机再导入：指纹命中，skip 全跳过；copy 另存副本。
		const skipper = service({ chooseOpenPath: async () => pkg?.path as string });
		const skipped = await skipper.importPackageFile("skip");
		expect(skipped?.duplicateCount).toBe(2);
		expect(skipped?.importedCount).toBe(0);
		const copier = service({ chooseOpenPath: async () => pkg?.path as string });
		const copied = await copier.importPackageFile("copy");
		expect(copied?.importedCount).toBe(2);
	});
});
