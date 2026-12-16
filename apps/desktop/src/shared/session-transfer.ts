/**
 * 会话迁移的共享合同：外部 Agent 会话扫描/导入、自有会话导出/导入。
 *
 * 安全口径：扫描只读本机 Claude Code / Codex / Gemini CLI / OpenCode / OpenClaw 的会话存储，永不改写源文件；
 * 渲染层只拿到元数据与预览文本，导入时回传的源路径由主进程按扫描根目录
 * 做包含校验后才读取。导出文件是用户自己的会话内容，落盘走系统保存对话框。
 */

export const SESSION_TRANSFER_CHANNELS = {
	scanExternal: "centfox:session-transfer:scan-external",
	previewExternal: "centfox:session-transfer:preview-external",
	importExternal: "centfox:session-transfer:import-external",
	exportSession: "centfox:session-transfer:export-session",
	importSessionFile: "centfox:session-transfer:import-session-file",
	exportPackage: "centfox:session-transfer:export-package",
	importPackage: "centfox:session-transfer:import-package",
} as const;

export type ExternalSessionSource = "claude-code" | "codex" | "gemini-cli" | "opencode" | "openclaw";

export const EXTERNAL_SESSION_SOURCES: readonly ExternalSessionSource[] = [
	"claude-code",
	"codex",
	"gemini-cli",
	"opencode",
	"openclaw",
];

export interface ExternalSessionMeta {
	/** 列表内稳定 id：`<source>:<源会话 id>`。 */
	id: string;
	source: ExternalSessionSource;
	sourceSessionId: string;
	/** 源文件绝对路径（OpenCode 为数据库路径）；导入时回传，主进程校验必须落在对应扫描根内。 */
	sourcePath: string;
	title: string;
	/** 原项目目录（源会话记录的 cwd），未知时缺省。 */
	projectDir?: string;
	createdAt: number;
	updatedAt: number;
	/** 头尾扫描估算的消息条数（user+assistant+tool），全量导入时以实际为准。 */
	messageCount: number;
	sizeBytes: number;
	/** 该源会话此前已导入过（去重台账命中），再次导入会被跳过。 */
	alreadyImported: boolean;
}

export interface ExternalSessionPreviewMessage {
	role: "user" | "assistant" | "tool";
	text: string;
	timestamp: number;
}

export interface ExternalSessionPreview {
	meta: ExternalSessionMeta;
	messages: ExternalSessionPreviewMessage[];
	/** 预览只截取前若干条；true 表示后面还有更多。 */
	truncated: boolean;
}

export interface ExternalSessionImportItemResult {
	id: string;
	status: "imported" | "duplicate" | "failed";
	title: string;
	/** 导入后 Centfox 会话文件路径与所属 cwd（imported 时有）。 */
	sessionPath?: string;
	cwd?: string;
	messageCount?: number;
	error?: string;
}

export interface ExternalSessionImportResult {
	results: ExternalSessionImportItemResult[];
	importedCount: number;
	duplicateCount: number;
	failedCount: number;
}

export type SessionExportFormat = "markdown" | "json";

export interface SessionExportResult {
	path: string;
	format: SessionExportFormat;
	messageCount: number;
}

export interface SessionFileImportResult {
	sessionPath: string;
	cwd: string;
	title: string;
	messageCount: number;
}

/** 归一化消息块：与 Centfox 会话消息内容同构，导入时可直接落盘。 */
export type TransferContentBlock =
	| { type: "text"; text: string }
	| { type: "thinking"; thinking: string }
	| { type: "toolCall"; id: string; name: string; arguments: Record<string, unknown> }
	| { type: "image"; data: string; mimeType: string };

export type TransferMessage =
	| { role: "user"; content: string | TransferContentBlock[]; timestamp: number }
	| {
			role: "assistant";
			content: TransferContentBlock[];
			api: string;
			provider: string;
			model: string;
			stopReason: "stop" | "length" | "toolUse" | "error" | "aborted";
			timestamp: number;
	  }
	| {
			role: "toolResult";
			toolCallId: string;
			toolName: string;
			content: TransferContentBlock[];
			isError: boolean;
			timestamp: number;
	  };

export const SESSION_EXPORT_FORMAT = "centfox-session";
export const SESSION_EXPORT_VERSION = 1;

export interface SessionExportFile {
	format: typeof SESSION_EXPORT_FORMAT;
	version: typeof SESSION_EXPORT_VERSION;
	exportedAt: string;
	session: {
		name?: string;
		cwd?: string;
		createdAt: number;
		/** 来源标注，如 `claude-code:<id>`；自有会话缺省。 */
		source?: string;
	};
	messages: TransferMessage[];
}

export function buildSessionExportFile(input: {
	name?: string;
	cwd?: string;
	createdAt: number;
	source?: string;
	messages: readonly TransferMessage[];
	exportedAt: string;
}): SessionExportFile {
	return {
		format: SESSION_EXPORT_FORMAT,
		version: SESSION_EXPORT_VERSION,
		exportedAt: input.exportedAt,
		session: {
			...(input.name ? { name: input.name } : {}),
			...(input.cwd ? { cwd: input.cwd } : {}),
			createdAt: input.createdAt,
			...(input.source ? { source: input.source } : {}),
		},
		messages: [...input.messages],
	};
}

export type SessionExportParseResult =
	| { ok: true; file: SessionExportFile }
	| { ok: false; code: "invalid-json" | "invalid-format" | "unsupported-version" | "empty" };

/** 解析自有会话导出 JSON；只做结构校验，消息块逐条收窄、坏块丢弃。 */
export function parseSessionExportFile(text: string): SessionExportParseResult {
	let raw: unknown;
	try {
		raw = JSON.parse(text) as unknown;
	} catch {
		return { ok: false, code: "invalid-json" };
	}
	if (!isRecord(raw) || raw.format !== SESSION_EXPORT_FORMAT) return { ok: false, code: "invalid-format" };
	if (raw.version !== SESSION_EXPORT_VERSION) return { ok: false, code: "unsupported-version" };
	if (!Array.isArray(raw.messages)) return { ok: false, code: "invalid-format" };
	const messages = raw.messages.map(normalizeTransferMessage).filter((m): m is TransferMessage => m !== undefined);
	if (messages.length === 0) return { ok: false, code: "empty" };
	const session = isRecord(raw.session) ? raw.session : {};
	return {
		ok: true,
		file: {
			format: SESSION_EXPORT_FORMAT,
			version: SESSION_EXPORT_VERSION,
			exportedAt: typeof raw.exportedAt === "string" ? raw.exportedAt : new Date(0).toISOString(),
			session: {
				...(typeof session.name === "string" && session.name ? { name: session.name } : {}),
				...(typeof session.cwd === "string" && session.cwd ? { cwd: session.cwd } : {}),
				createdAt: typeof session.createdAt === "number" ? session.createdAt : 0,
				...(typeof session.source === "string" && session.source ? { source: session.source } : {}),
			},
			messages,
		},
	};
}

export function normalizeTransferMessage(raw: unknown): TransferMessage | undefined {
	if (!isRecord(raw)) return undefined;
	const timestamp = typeof raw.timestamp === "number" && Number.isFinite(raw.timestamp) ? raw.timestamp : 0;
	if (raw.role === "user") {
		if (typeof raw.content === "string") {
			return raw.content ? { role: "user", content: raw.content, timestamp } : undefined;
		}
		const blocks = normalizeBlocks(raw.content);
		return blocks.length > 0 ? { role: "user", content: blocks, timestamp } : undefined;
	}
	if (raw.role === "assistant") {
		const blocks = normalizeBlocks(raw.content);
		if (blocks.length === 0) return undefined;
		const stopReason = ["stop", "length", "toolUse", "error", "aborted"].includes(raw.stopReason as string)
			? (raw.stopReason as "stop" | "length" | "toolUse" | "error" | "aborted")
			: "stop";
		return {
			role: "assistant",
			content: blocks,
			api: typeof raw.api === "string" && raw.api ? raw.api : "imported",
			provider: typeof raw.provider === "string" && raw.provider ? raw.provider : "imported",
			model: typeof raw.model === "string" && raw.model ? raw.model : "imported",
			stopReason,
			timestamp,
		};
	}
	if (raw.role === "toolResult") {
		const blocks = normalizeBlocks(raw.content);
		if (blocks.length === 0) return undefined;
		return {
			role: "toolResult",
			toolCallId: typeof raw.toolCallId === "string" ? raw.toolCallId : "",
			toolName: typeof raw.toolName === "string" && raw.toolName ? raw.toolName : "tool",
			content: blocks,
			isError: raw.isError === true,
			timestamp,
		};
	}
	return undefined;
}

function normalizeBlocks(raw: unknown): TransferContentBlock[] {
	if (!Array.isArray(raw)) return [];
	const blocks: TransferContentBlock[] = [];
	for (const item of raw) {
		if (!isRecord(item)) continue;
		if (item.type === "text" && typeof item.text === "string" && item.text) {
			blocks.push({ type: "text", text: item.text });
		} else if (item.type === "thinking" && typeof item.thinking === "string" && item.thinking) {
			blocks.push({ type: "thinking", thinking: item.thinking });
		} else if (item.type === "toolCall" && typeof item.name === "string" && item.name) {
			blocks.push({
				type: "toolCall",
				id: typeof item.id === "string" ? item.id : "",
				name: item.name,
				arguments: isRecord(item.arguments) ? item.arguments : {},
			});
		} else if (item.type === "image" && typeof item.data === "string" && typeof item.mimeType === "string") {
			blocks.push({ type: "image", data: item.data, mimeType: item.mimeType });
		}
	}
	return blocks;
}

/** 提取一条消息的纯文本（预览/标题/Markdown 共用）。 */
export function transferMessageText(message: TransferMessage): string {
	if (message.role === "user" && typeof message.content === "string") return message.content;
	const blocks = message.content as TransferContentBlock[];
	return blocks
		.map((block) => {
			if (block.type === "text") return block.text;
			if (block.type === "thinking") return block.thinking;
			if (block.type === "toolCall") return `[tool: ${block.name}]`;
			return "[image]";
		})
		.filter(Boolean)
		.join("\n");
}

/** 导出 Markdown：标题 + 元信息 + 按角色分节，工具调用/结果保留原文代码块。 */
export function renderSessionMarkdown(file: SessionExportFile): string {
	const title = file.session.name?.trim() || "Centfox Session";
	const lines: string[] = [`# ${title}`, ""];
	if (file.session.cwd) lines.push(`- Project: \`${file.session.cwd}\``);
	if (file.session.source) lines.push(`- Source: ${file.session.source}`);
	lines.push(`- Exported: ${file.exportedAt}`, "");
	for (const message of file.messages) {
		const when = message.timestamp > 0 ? ` · ${new Date(message.timestamp).toISOString()}` : "";
		if (message.role === "user") {
			lines.push(`## User${when}`, "", transferMessageText(message), "");
		} else if (message.role === "assistant") {
			lines.push(`## Assistant${when}`, "");
			for (const block of message.content) {
				if (block.type === "text") lines.push(block.text, "");
				else if (block.type === "thinking")
					lines.push("<details><summary>Thinking</summary>", "", block.thinking, "", "</details>", "");
				else if (block.type === "toolCall") {
					lines.push(`**Tool call: ${block.name}**`, "", "```json", safeJson(block.arguments), "```", "");
				} else lines.push("[image]", "");
			}
		} else {
			lines.push(
				`### Tool result: ${message.toolName}${message.isError ? " (error)" : ""}${when}`,
				"",
				"```",
				transferMessageText(message),
				"```",
				"",
			);
		}
	}
	return `${lines.join("\n").trimEnd()}\n`;
}

function safeJson(value: unknown): string {
	try {
		return JSON.stringify(value, null, 2) ?? "{}";
	} catch {
		return "{}";
	}
}

export const SESSION_PACKAGE_FORMAT = "centfox-session-package";
export const SESSION_PACKAGE_VERSION = 1;

/** 批量完整包：换机迁移用，一包多会话，含每会话元数据。 */
export interface SessionExportPackage {
	format: typeof SESSION_PACKAGE_FORMAT;
	version: typeof SESSION_PACKAGE_VERSION;
	exportedAt: string;
	sessions: PackageSessionEntry[];
}

export interface PackageSessionEntry {
	name?: string;
	cwd?: string;
	createdAt: number;
	source?: string;
	messageCount: number;
	messages: TransferMessage[];
}

export function buildSessionExportPackage(input: {
	sessions: readonly PackageSessionEntry[];
	exportedAt: string;
}): SessionExportPackage {
	return {
		format: SESSION_PACKAGE_FORMAT,
		version: SESSION_PACKAGE_VERSION,
		exportedAt: input.exportedAt,
		sessions: input.sessions.map((session) => ({ ...session, messageCount: session.messages.length })),
	};
}

export type SessionPackageParseResult =
	| { ok: true; pkg: SessionExportPackage }
	| { ok: false; code: "invalid-json" | "invalid-format" | "unsupported-version" | "empty" };

export function parseSessionExportPackage(text: string): SessionPackageParseResult {
	let raw: unknown;
	try {
		raw = JSON.parse(text) as unknown;
	} catch {
		return { ok: false, code: "invalid-json" };
	}
	if (!isRecord(raw) || raw.format !== SESSION_PACKAGE_FORMAT) return { ok: false, code: "invalid-format" };
	if (raw.version !== SESSION_PACKAGE_VERSION) return { ok: false, code: "unsupported-version" };
	if (!Array.isArray(raw.sessions)) return { ok: false, code: "invalid-format" };
	const sessions: PackageSessionEntry[] = [];
	for (const item of raw.sessions) {
		if (!isRecord(item) || !Array.isArray(item.messages)) continue;
		const messages = item.messages.map(normalizeTransferMessage).filter((m): m is TransferMessage => m !== undefined);
		if (messages.length === 0) continue;
		sessions.push({
			...(typeof item.name === "string" && item.name ? { name: item.name } : {}),
			...(typeof item.cwd === "string" && item.cwd ? { cwd: item.cwd } : {}),
			createdAt: typeof item.createdAt === "number" ? item.createdAt : 0,
			...(typeof item.source === "string" && item.source ? { source: item.source } : {}),
			messageCount: messages.length,
			messages,
		});
	}
	if (sessions.length === 0) return { ok: false, code: "empty" };
	return {
		ok: true,
		pkg: {
			format: SESSION_PACKAGE_FORMAT,
			version: SESSION_PACKAGE_VERSION,
			exportedAt: typeof raw.exportedAt === "string" ? raw.exportedAt : new Date(0).toISOString(),
			sessions,
		},
	};
}

/** 导入冲突策略：同指纹会话已存在时跳过，或另存一份副本。 */
export type SessionImportConflictStrategy = "skip" | "copy";

export interface SessionPackageImportItemResult {
	title: string;
	status: "imported" | "duplicate" | "failed";
	sessionPath?: string;
	cwd?: string;
	messageCount?: number;
	error?: string;
}

export interface SessionPackageImportResult {
	results: SessionPackageImportItemResult[];
	importedCount: number;
	duplicateCount: number;
	failedCount: number;
}

export interface SessionPackageExportResult {
	path: string;
	sessionCount: number;
	messageCount: number;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
