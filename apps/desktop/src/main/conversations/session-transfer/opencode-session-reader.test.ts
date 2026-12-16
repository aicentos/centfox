import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadOpenCodeSession, scanOpenCodeSessions } from "./opencode-session-reader.js";
import { SqliteReadonlyDatabase } from "./sqlite-readonly.js";

/**
 * 用 Node 内置 node:sqlite 造真实库（含 WAL 未 checkpoint 数据与
 * overflow 大文本），再用纯 TS 只读读取器读回——Electron 里没有
 * node:sqlite，这正是读取器存在的理由。
 */
describe("opencode sqlite reader", () => {
	let root: string;
	let dbPath: string;

	beforeEach(async () => {
		root = await mkdtemp(join(tmpdir(), "centfox-opencode-"));
		dbPath = join(root, "opencode.db");
		// eslint-disable-next-line @typescript-eslint/no-require-imports
		const { DatabaseSync } = (await import("node:sqlite")) as typeof import("node:sqlite");
		const db = new DatabaseSync(dbPath);
		db.exec("PRAGMA journal_mode=WAL;");
		db.exec(`
			CREATE TABLE project (id TEXT PRIMARY KEY, worktree TEXT, time_created INTEGER, time_updated INTEGER);
			CREATE TABLE session (id TEXT PRIMARY KEY, project_id TEXT, slug TEXT, title TEXT, directory TEXT, time_created INTEGER, time_updated INTEGER);
			CREATE TABLE message (id TEXT PRIMARY KEY, session_id TEXT, time_created INTEGER, time_updated INTEGER, data TEXT);
			CREATE TABLE part (id TEXT PRIMARY KEY, message_id TEXT, session_id TEXT, time_created INTEGER, time_updated INTEGER, data TEXT);
			CREATE TABLE session_v2 (id TEXT PRIMARY KEY, project_id TEXT, slug TEXT, title TEXT, directory TEXT, time_created INTEGER, time_updated INTEGER);
			CREATE TABLE session_message (id TEXT PRIMARY KEY, session_id TEXT, type TEXT, seq INTEGER, time_created INTEGER, time_updated INTEGER, data TEXT);
		`);
		const insert = (sql: string, ...params: (string | number)[]) => db.prepare(sql).run(...params);
		insert("INSERT INTO session VALUES (?,?,?,?,?,?,?)", "ses_1", "p1", "slug", "修构建", "/tmp/oc-proj", 1000, 2000);
		insert(
			"INSERT INTO message VALUES (?,?,?,?,?)",
			"msg_1",
			"ses_1",
			1100,
			1100,
			JSON.stringify({ role: "user", time: { created: 1100 } }),
		);
		insert(
			"INSERT INTO part VALUES (?,?,?,?,?,?)",
			"prt_1",
			"msg_1",
			"ses_1",
			1100,
			1100,
			JSON.stringify({ type: "text", text: "构建挂了" }),
		);
		insert(
			"INSERT INTO message VALUES (?,?,?,?,?)",
			"msg_2",
			"ses_1",
			1200,
			1200,
			JSON.stringify({ role: "assistant", modelID: "gpt-5.6-sol", providerID: "openai" }),
		);
		insert(
			"INSERT INTO part VALUES (?,?,?,?,?,?)",
			"prt_2",
			"msg_2",
			"ses_1",
			1200,
			1200,
			JSON.stringify({ type: "reasoning", text: "看日志" }),
		);
		insert(
			"INSERT INTO part VALUES (?,?,?,?,?,?)",
			"prt_3",
			"msg_2",
			"ses_1",
			1201,
			1201,
			JSON.stringify({
				type: "tool",
				tool: "bash",
				callID: "call_1",
				state: { status: "completed", input: { command: "bun build" }, output: "x".repeat(9000) },
			}),
		);
		// v2 会话
		insert(
			"INSERT INTO session_v2 VALUES (?,?,?,?,?,?,?)",
			"ses_2",
			"p1",
			"slug2",
			"v2 会话",
			"/tmp/oc2",
			3000,
			4000,
		);
		insert(
			"INSERT INTO session_message VALUES (?,?,?,?,?,?,?)",
			"sm_1",
			"ses_2",
			"user",
			1,
			3100,
			3100,
			JSON.stringify({ text: "v2 你好" }),
		);
		insert(
			"INSERT INTO session_message VALUES (?,?,?,?,?,?,?)",
			"sm_2",
			"ses_2",
			"assistant",
			2,
			3200,
			3200,
			JSON.stringify({
				model: { id: "claude-sonnet-4-5" },
				content: [{ type: "text", text: "v2 收到" }],
			}),
		);
		// 不 checkpoint 直接关：数据留在 WAL 里，读取器必须回放。
		db.close();
	});

	afterEach(async () => {
		await rm(root, { recursive: true, force: true });
	});

	it("reads tables/rows including WAL and overflow payloads", async () => {
		const db = await SqliteReadonlyDatabase.open(dbPath);
		const names = db.tables().map((table) => table.name);
		expect(names).toContain("session");
		expect(names).toContain("session_message");
		const part = db.tables().find((table) => table.name === "part") as NonNullable<
			ReturnType<typeof db.tables>[number]
		>;
		const rows = db.rows(part);
		expect(rows).toHaveLength(3);
		expect(String(rows[2]?.data)).toContain("x".repeat(9000));
	});

	it("scans v1+v2 sessions and loads messages", async () => {
		const metas = await scanOpenCodeSessions(dbPath);
		expect(metas.map((m) => m.sourceSessionId).sort()).toEqual(["ses_1", "ses_2"]);
		expect(metas.find((m) => m.sourceSessionId === "ses_1")).toMatchObject({
			title: "修构建",
			projectDir: "/tmp/oc-proj",
			messageCount: 2,
		});

		const v1 = await loadOpenCodeSession(dbPath, "ses_1");
		expect(v1.messages.map((m) => m.role)).toEqual(["user", "assistant", "toolResult"]);
		const assistant = v1.messages[1];
		if (assistant.role === "assistant") {
			expect(assistant.content.map((b) => b.type)).toEqual(["thinking", "toolCall"]);
		}
		const toolResult = v1.messages[2];
		if (toolResult.role === "toolResult") {
			const block = toolResult.content[0];
			if (block.type === "text") expect(block.text).toHaveLength(9000);
		}

		const v2 = await loadOpenCodeSession(dbPath, "ses_2");
		expect(v2.messages.map((m) => m.role)).toEqual(["user", "assistant"]);
		expect(v2.projectDir).toBe("/tmp/oc2");
	});
});
