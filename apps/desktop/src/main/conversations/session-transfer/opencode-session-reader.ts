import { stat } from "node:fs/promises";
import { isRecord, type TransferContentBlock, type TransferMessage } from "../../../shared/session-transfer.js";
import type { ParsedExternalSession } from "./external-session-parser.js";
import { SqliteReadonlyDatabase, type SqliteValue } from "./sqlite-readonly.js";

/**
 * OpenCode 会话读取：~/.local/share/opencode/opencode.db（SQLite，只读）。
 * 兼容 1.x（session/message/part）与 2.x（session_v2/session_message，
 * 部分版本还有 session_part）。表结构以实际存在的表为准，不猜版本。
 */

export interface OpenCodeSessionMeta {
	sourceSessionId: string;
	title: string;
	projectDir?: string;
	createdAt: number;
	updatedAt: number;
	messageCount: number;
	sizeBytes: number;
}

interface SessionRow {
	id: string;
	title?: string;
	directory?: string;
	createdAt: number;
	updatedAt: number;
	v2: boolean;
}

export async function scanOpenCodeSessions(dbPath: string): Promise<OpenCodeSessionMeta[]> {
	const db = await SqliteReadonlyDatabase.open(dbPath);
	const info = await stat(dbPath);
	const sessions = readSessionRows(db);
	const counts = countMessages(db);
	return sessions
		.filter((session) => (counts.get(session.id) ?? 0) > 0)
		.map((session) => ({
			sourceSessionId: session.id,
			title: session.title?.trim() || session.id,
			...(session.directory ? { projectDir: session.directory } : {}),
			createdAt: session.createdAt,
			updatedAt: session.updatedAt,
			messageCount: counts.get(session.id) ?? 0,
			sizeBytes: info.size,
		}))
		.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function loadOpenCodeSession(dbPath: string, sessionId: string): Promise<ParsedExternalSession> {
	const db = await SqliteReadonlyDatabase.open(dbPath);
	const session = readSessionRows(db).find((row) => row.id === sessionId);
	if (!session) throw new Error("OpenCode session not found.");
	const messages = session.v2 ? loadV2Messages(db, sessionId) : loadV1Messages(db, sessionId);
	return {
		sourceSessionId: session.id,
		title: session.title?.trim() || undefined,
		projectDir: session.directory,
		createdAt: session.createdAt,
		messages,
	};
}

function readSessionRows(db: SqliteReadonlyDatabase): SessionRow[] {
	const tables = new Map(db.tables().map((table) => [table.name, table]));
	const rows: SessionRow[] = [];
	const seen = new Set<string>();
	const v2 = tables.get("session_v2");
	if (v2) {
		for (const row of db.rows(v2)) {
			const id = asString(row.id);
			if (!id || seen.has(id)) continue;
			seen.add(id);
			rows.push({
				id,
				title: asString(row.title),
				directory: asString(row.directory),
				createdAt: asNumber(row.time_created) ?? 0,
				updatedAt: asNumber(row.time_updated) ?? asNumber(row.time_created) ?? 0,
				v2: true,
			});
		}
	}
	const v1 = tables.get("session");
	if (v1) {
		for (const row of db.rows(v1)) {
			const id = asString(row.id);
			if (!id || seen.has(id)) continue;
			seen.add(id);
			rows.push({
				id,
				title: asString(row.title),
				directory: asString(row.directory),
				createdAt: asNumber(row.time_created) ?? 0,
				updatedAt: asNumber(row.time_updated) ?? asNumber(row.time_created) ?? 0,
				v2: false,
			});
		}
	}
	return rows;
}

function countMessages(db: SqliteReadonlyDatabase): Map<string, number> {
	const tables = new Map(db.tables().map((table) => [table.name, table]));
	const counts = new Map<string, number>();
	for (const name of ["session_message", "message"]) {
		const table = tables.get(name);
		if (!table) continue;
		for (const row of db.rows(table)) {
			const sessionId = asString(row.session_id);
			if (sessionId) counts.set(sessionId, (counts.get(sessionId) ?? 0) + 1);
		}
	}
	return counts;
}

function loadV1Messages(db: SqliteReadonlyDatabase, sessionId: string): TransferMessage[] {
	const tables = new Map(db.tables().map((table) => [table.name, table]));
	const messageTable = tables.get("message");
	const partTable = tables.get("part");
	if (!messageTable) return [];
	const partsByMessage = new Map<string, Record<string, unknown>[]>();
	if (partTable) {
		for (const row of db.rows(partTable)) {
			if (asString(row.session_id) !== sessionId) continue;
			const messageId = asString(row.message_id);
			const data = parseJson(row.data);
			if (!messageId || !isRecord(data)) continue;
			const list = partsByMessage.get(messageId) ?? [];
			list.push(data);
			partsByMessage.set(messageId, list);
		}
	}
	const messages: TransferMessage[] = [];
	const rows = db
		.rows(messageTable)
		.filter((row) => asString(row.session_id) === sessionId)
		.sort((a, b) => (asNumber(a.time_created) ?? 0) - (asNumber(b.time_created) ?? 0));
	for (const row of rows) {
		const data = parseJson(row.data);
		if (!isRecord(data)) continue;
		const ts = asNumber(row.time_created) ?? 0;
		const parts = partsByMessage.get(asString(row.id) ?? "") ?? [];
		convertOpenCodeMessage(data, parts, ts, messages);
	}
	return messages;
}

function loadV2Messages(db: SqliteReadonlyDatabase, sessionId: string): TransferMessage[] {
	const tables = new Map(db.tables().map((table) => [table.name, table]));
	const table = tables.get("session_message");
	if (!table) return loadV1Messages(db, sessionId);
	const partTable = tables.get("session_part");
	const partsByMessage = new Map<string, Record<string, unknown>[]>();
	if (partTable) {
		const partRows = db
			.rows(partTable)
			.filter((row) => asString(row.session_id) === sessionId)
			.sort((a, b) => (asNumber(a.ordinal) ?? 0) - (asNumber(b.ordinal) ?? 0));
		for (const row of partRows) {
			const messageId = asString(row.message_id) ?? asString(row.session_message_id);
			const data = parseJson(row.data);
			const part = isRecord(data) ? data : { type: asString(row.type), text: asString(row.text) };
			if (!messageId) continue;
			const list = partsByMessage.get(messageId) ?? [];
			list.push(part);
			partsByMessage.set(messageId, list);
		}
	}
	const messages: TransferMessage[] = [];
	const rows = db
		.rows(table)
		.filter((row) => asString(row.session_id) === sessionId)
		.sort(
			(a, b) =>
				(asNumber(a.seq) ?? asNumber(a.time_created) ?? 0) - (asNumber(b.seq) ?? asNumber(b.time_created) ?? 0),
		);
	for (const row of rows) {
		const type = asString(row.type);
		const data = parseJson(row.data);
		if (!isRecord(data)) continue;
		const ts = asNumber(row.time_created) ?? 0;
		if (type === "user") {
			const text = typeof data.text === "string" ? data.text : contentText(data.content);
			if (text.trim()) messages.push({ role: "user", content: text, timestamp: ts });
			continue;
		}
		if (type === "compaction") {
			const summary = typeof data.summary === "string" ? data.summary : contentText(data.content);
			if (summary) messages.push({ role: "user", content: `[compacted context]\n${summary}`, timestamp: ts });
			continue;
		}
		if (type !== "assistant") continue;
		const inlineParts = Array.isArray(data.content) ? data.content.filter(isRecord) : [];
		const parts = [...(partsByMessage.get(asString(row.id) ?? "") ?? []), ...inlineParts];
		const model = isRecord(data.model) && typeof data.model.id === "string" ? data.model.id : "opencode";
		convertAssistantParts(parts, model, ts, messages);
	}
	return messages;
}

function convertOpenCodeMessage(
	data: Record<string, unknown>,
	parts: readonly Record<string, unknown>[],
	ts: number,
	out: TransferMessage[],
): void {
	if (data.role === "user") {
		const text = parts
			.filter((part) => part.type === "text" && typeof part.text === "string")
			.map((part) => part.text as string)
			.join("\n")
			.trim();
		if (text) out.push({ role: "user", content: text, timestamp: ts });
		return;
	}
	if (data.role !== "assistant") return;
	const model = typeof data.modelID === "string" && data.modelID ? data.modelID : "opencode";
	convertAssistantParts(parts, model, ts, out);
}

function convertAssistantParts(
	parts: readonly Record<string, unknown>[],
	model: string,
	ts: number,
	out: TransferMessage[],
): void {
	const blocks: TransferContentBlock[] = [];
	const toolResults: TransferMessage[] = [];
	for (const part of parts) {
		if (part.type === "text" && typeof part.text === "string" && part.text) {
			blocks.push({ type: "text", text: part.text });
		} else if (part.type === "reasoning" && typeof part.text === "string" && part.text) {
			blocks.push({ type: "thinking", thinking: part.text });
		} else if (part.type === "tool") {
			const name = typeof part.tool === "string" ? part.tool : typeof part.name === "string" ? part.name : "tool";
			const callId = typeof part.callID === "string" ? part.callID : typeof part.id === "string" ? part.id : "";
			const state = isRecord(part.state) ? part.state : {};
			blocks.push({
				type: "toolCall",
				id: callId,
				name,
				arguments: isRecord(state.input) ? state.input : isRecord(part.input) ? part.input : {},
			});
			const output =
				typeof state.output === "string"
					? state.output
					: typeof state.content === "string"
						? state.content
						: contentText(state.content);
			if (output || state.status === "error") {
				toolResults.push({
					role: "toolResult",
					toolCallId: callId,
					toolName: name,
					content: [{ type: "text", text: output || "(empty result)" }],
					isError: state.status === "error",
					timestamp: ts,
				});
			}
		} else if (part.type === "compaction") {
		}
		// step-start/step-finish/patch/snapshot 等过程 part 不进会话。
	}
	if (blocks.length > 0) {
		out.push({
			role: "assistant",
			content: blocks,
			api: "opencode",
			provider: "opencode",
			model,
			stopReason: blocks.some((b) => b.type === "toolCall") ? "toolUse" : "stop",
			timestamp: ts,
		});
	}
	out.push(...toolResults);
}

function contentText(content: unknown): string {
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return "";
	return content
		.map((part) => (isRecord(part) && typeof part.text === "string" ? part.text : ""))
		.filter(Boolean)
		.join("\n");
}

function parseJson(value: SqliteValue | undefined): unknown {
	if (typeof value !== "string") return undefined;
	try {
		return JSON.parse(value) as unknown;
	} catch {
		return undefined;
	}
}

function asString(value: SqliteValue | undefined): string | undefined {
	return typeof value === "string" && value ? value : undefined;
}

function asNumber(value: SqliteValue | undefined): number | undefined {
	if (typeof value === "number" && Number.isFinite(value)) return value;
	if (typeof value === "bigint") return Number(value);
	return undefined;
}
