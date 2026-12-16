import { describe, expect, it } from "vitest";
import {
	buildSessionExportFile,
	parseSessionExportFile,
	renderSessionMarkdown,
	type TransferMessage,
} from "./session-transfer.js";

const messages: TransferMessage[] = [
	{ role: "user", content: "帮我修 bug", timestamp: 1000 },
	{
		role: "assistant",
		content: [
			{ type: "thinking", thinking: "先看日志" },
			{ type: "text", text: "好的" },
			{ type: "toolCall", id: "t1", name: "bash", arguments: { command: "ls" } },
		],
		api: "anthropic-messages",
		provider: "anthropic",
		model: "claude-sonnet-4-5",
		stopReason: "toolUse",
		timestamp: 2000,
	},
	{
		role: "toolResult",
		toolCallId: "t1",
		toolName: "bash",
		content: [{ type: "text", text: "file.txt" }],
		isError: false,
		timestamp: 3000,
	},
];

describe("session export file", () => {
	it("round-trips through build/parse", () => {
		const file = buildSessionExportFile({
			name: "修 bug",
			cwd: "/tmp/proj",
			createdAt: 1000,
			messages,
			exportedAt: "2026-12-16T00:00:00.000Z",
		});
		const parsed = parseSessionExportFile(JSON.stringify(file));
		expect(parsed.ok).toBe(true);
		if (parsed.ok) {
			expect(parsed.file.session.name).toBe("修 bug");
			expect(parsed.file.messages).toHaveLength(3);
			expect(parsed.file.messages[1]).toMatchObject({ role: "assistant", model: "claude-sonnet-4-5" });
		}
	});

	it("rejects bad json, wrong format, wrong version and empty messages", () => {
		expect(parseSessionExportFile("{nope")).toEqual({ ok: false, code: "invalid-json" });
		expect(parseSessionExportFile(JSON.stringify({ format: "other", version: 1, messages }))).toEqual({
			ok: false,
			code: "invalid-format",
		});
		expect(parseSessionExportFile(JSON.stringify({ format: "centfox-session", version: 99, messages }))).toEqual({
			ok: false,
			code: "unsupported-version",
		});
		expect(parseSessionExportFile(JSON.stringify({ format: "centfox-session", version: 1, messages: [] }))).toEqual({
			ok: false,
			code: "empty",
		});
	});

	it("drops malformed messages and blocks instead of failing the whole file", () => {
		const parsed = parseSessionExportFile(
			JSON.stringify({
				format: "centfox-session",
				version: 1,
				session: { createdAt: 1 },
				messages: [
					{ role: "user", content: "hi", timestamp: 1 },
					{ role: "system", content: "ignore me" },
					{ role: "assistant", content: [{ type: "text", text: "ok" }, { type: "bogus" }], timestamp: 2 },
				],
			}),
		);
		expect(parsed.ok).toBe(true);
		if (parsed.ok) expect(parsed.file.messages).toHaveLength(2);
	});

	it("renders markdown with roles, thinking fold and tool blocks", () => {
		const file = buildSessionExportFile({
			name: "修 bug",
			cwd: "/tmp/proj",
			createdAt: 1000,
			source: "claude-code:abc",
			messages,
			exportedAt: "2026-12-16T00:00:00.000Z",
		});
		const md = renderSessionMarkdown(file);
		expect(md).toContain("# 修 bug");
		expect(md).toContain("## User");
		expect(md).toContain("帮我修 bug");
		expect(md).toContain("<summary>Thinking</summary>");
		expect(md).toContain("**Tool call: bash**");
		expect(md).toContain("### Tool result: bash");
		expect(md).toContain("file.txt");
	});
});
