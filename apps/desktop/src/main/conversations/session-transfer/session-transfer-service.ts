import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { getCentfoxHomePath } from "@centfox/action-rpc";
import { codingAgentSessionShardPath } from "@centfox/coding-agent/bootstrap";
import type { ConversationDocumentEntry } from "@centfox/runtime-core/conversation";
import {
	FileConversationRuntimeSessionFileHistoryReader,
	parseLegacySessionDocument,
	publishConversationSeed,
} from "@centfox/runtime-node/conversation";
import { dialog } from "electron";
import {
	buildSessionExportFile,
	buildSessionExportPackage,
	type ExternalSessionImportItemResult,
	type ExternalSessionImportResult,
	type ExternalSessionMeta,
	type ExternalSessionPreview,
	type ExternalSessionSource,
	isRecord,
	normalizeTransferMessage,
	type PackageSessionEntry,
	parseSessionExportFile,
	parseSessionExportPackage,
	renderSessionMarkdown,
	type SessionExportFormat,
	type SessionExportResult,
	type SessionFileImportResult,
	type SessionImportConflictStrategy,
	type SessionPackageExportResult,
	type SessionPackageImportItemResult,
	type SessionPackageImportResult,
	type TransferMessage,
} from "../../../shared/session-transfer.js";
import {
	DEFAULT_CONVERSATION_CWD,
	DEFAULT_CONVERSATION_SESSION_DIR,
	readConfigSync,
	updateDesktopConfig,
} from "../../config/desktop-config-store.js";
import { getAppLogger } from "../../logger.js";
import { emitConversationListChanged } from "../conversation-list-events.js";
import { resolveDesktopRuntimeSessionRoots } from "../session-catalog-roots.js";
import {
	type ParsedExternalSession,
	parseExternalSessionLines,
	parseGeminiDocument,
} from "./external-session-parser.js";
import {
	assertExternalSessionPath,
	defaultExternalSessionRoots,
	type ExternalSessionRoots,
	scanExternalSessions,
} from "./external-session-scanner.js";
import { loadOpenCodeSession } from "./opencode-session-reader.js";

const log = getAppLogger("session-transfer");
const PREVIEW_MESSAGE_LIMIT = 30;
const PREVIEW_TEXT_LIMIT = 600;
const MAX_IMPORT_FILE_BYTES = 64 * 1024 * 1024;

interface ImportLedgerEntry {
	sessionPath: string;
	cwd: string;
	title: string;
	importedAt: number;
}

interface ImportLedger {
	version: 1;
	/** 外部会话去重：`<source>:<sourceSessionId>` → 导入结果。 */
	imports: Record<string, ImportLedgerEntry>;
	/** 内容指纹去重：包导入/单文件导入与外部导入共用，防换机重复导入。 */
	fingerprints: Record<string, ImportLedgerEntry>;
}

export interface ExternalImportItem {
	source: ExternalSessionSource;
	sourcePath: string;
	sourceSessionId?: string;
	projectDir?: string;
}

export interface SessionTransferServiceDeps {
	roots?: ExternalSessionRoots;
	ledgerPath?: string;
	/** 测试注入：跳过系统对话框直接给出目标/来源路径。 */
	chooseSavePath?: (defaultName: string, format: SessionExportFormat) => Promise<string | null>;
	chooseOpenPath?: () => Promise<string | null>;
}

export class SessionTransferService {
	private readonly roots: ExternalSessionRoots;
	private readonly ledgerPath: string;
	private readonly chooseSavePath: NonNullable<SessionTransferServiceDeps["chooseSavePath"]>;
	private readonly chooseOpenPath: NonNullable<SessionTransferServiceDeps["chooseOpenPath"]>;

	constructor(deps: SessionTransferServiceDeps = {}) {
		this.roots = deps.roots ?? defaultExternalSessionRoots();
		this.ledgerPath = deps.ledgerPath ?? join(getCentfoxHomePath(), "session-imports.json");
		this.chooseSavePath = deps.chooseSavePath ?? defaultChooseSavePath;
		this.chooseOpenPath = deps.chooseOpenPath ?? defaultChooseOpenPath;
	}

	async scanExternal(): Promise<ExternalSessionMeta[]> {
		const ledger = await this.readLedger();
		const keys = new Set<string>();
		for (const [key, entry] of Object.entries(ledger.imports)) {
			// 导入后的会话已被删除时允许重新导入，不再标记重复。
			if (await pathExists(entry.sessionPath)) keys.add(key);
		}
		return scanExternalSessions(this.roots, keys);
	}

	async previewExternal(
		source: ExternalSessionSource,
		sourcePath: string,
		sourceSessionIdHint?: string,
	): Promise<ExternalSessionPreview> {
		const realPath = await assertExternalSessionPath(this.roots, source, sourcePath);
		const parsed = await this.loadExternal(source, realPath, sourceSessionIdHint);
		const info = await stat(realPath);
		const sourceSessionId =
			parsed.sourceSessionId ?? sourceSessionIdHint ?? basename(realPath).replace(/\.(jsonl|json)$/i, "");
		const ledger = await this.readLedger();
		const meta: ExternalSessionMeta = {
			id: `${source}:${sourceSessionId}`,
			source,
			sourceSessionId,
			sourcePath: realPath,
			title: parsed.title ?? sourceSessionId,
			...(parsed.projectDir ? { projectDir: parsed.projectDir } : {}),
			createdAt: parsed.createdAt ?? Math.round(info.birthtimeMs || info.mtimeMs),
			updatedAt: Math.round(info.mtimeMs),
			messageCount: parsed.messages.length,
			sizeBytes: info.size,
			alreadyImported: Boolean(ledger.imports[`${source}:${sourceSessionId}`]),
		};
		return {
			meta,
			messages: parsed.messages.slice(0, PREVIEW_MESSAGE_LIMIT).map((message) => ({
				role: message.role === "toolResult" ? "tool" : message.role,
				text: previewText(message),
				timestamp: message.timestamp,
			})),
			truncated: parsed.messages.length > PREVIEW_MESSAGE_LIMIT,
		};
	}

	async importExternal(items: readonly ExternalImportItem[]): Promise<ExternalSessionImportResult> {
		const results: ExternalSessionImportItemResult[] = [];
		for (const item of items) {
			results.push(await this.importOneExternal(item));
		}
		return {
			results,
			importedCount: results.filter((r) => r.status === "imported").length,
			duplicateCount: results.filter((r) => r.status === "duplicate").length,
			failedCount: results.filter((r) => r.status === "failed").length,
		};
	}

	private async importOneExternal(item: ExternalImportItem): Promise<ExternalSessionImportItemResult> {
		const { source, sourcePath } = item;
		let title = basename(sourcePath);
		try {
			const realPath = await assertExternalSessionPath(this.roots, source, sourcePath);
			const parsed = await this.loadExternal(source, realPath, item.sourceSessionId);
			const sourceSessionId =
				parsed.sourceSessionId ?? item.sourceSessionId ?? basename(realPath).replace(/\.(jsonl|json)$/i, "");
			const id = `${source}:${sourceSessionId}`;
			title = parsed.title ?? sourceSessionId;
			if (parsed.messages.length === 0) {
				return { id, status: "failed", title, error: "No importable messages in this session." };
			}
			const ledger = await this.readLedger();
			const existing = ledger.imports[id];
			if (existing && (await pathExists(existing.sessionPath))) {
				return {
					id,
					status: "duplicate",
					title,
					sessionPath: existing.sessionPath,
					cwd: existing.cwd,
				};
			}
			const published = await this.publishImportedSession({
				title,
				messages: parsed.messages,
				createdAt: parsed.createdAt ?? Date.now(),
				projectDir: parsed.projectDir ?? item.projectDir,
				sourceLabel: id,
				sourcePath: realPath,
			});
			const entry: ImportLedgerEntry = {
				sessionPath: published.sessionPath,
				cwd: published.cwd,
				title,
				importedAt: Date.now(),
			};
			ledger.imports[id] = entry;
			ledger.fingerprints[sessionFingerprint(parsed.messages)] = entry;
			await this.writeLedger(ledger);
			log.info("external session imported", { source, sourceSessionId, cwd: published.cwd });
			return {
				id,
				status: "imported",
				title,
				sessionPath: published.sessionPath,
				cwd: published.cwd,
				messageCount: parsed.messages.length,
			};
		} catch (error) {
			log.warn("external session import failed", { source, error: String(error) });
			return {
				id: `${source}:${basename(sourcePath)}`,
				status: "failed",
				title,
				error: error instanceof Error ? error.message : String(error),
			};
		}
	}

	private async loadExternal(
		source: ExternalSessionSource,
		realPath: string,
		sourceSessionIdHint?: string,
	): Promise<ParsedExternalSession> {
		if (source === "opencode") {
			if (!sourceSessionIdHint) throw new Error("OpenCode import requires a session id.");
			return loadOpenCodeSession(realPath, sourceSessionIdHint);
		}
		if (source === "gemini-cli" && realPath.toLowerCase().endsWith(".json")) {
			const info = await stat(realPath);
			if (info.size > MAX_IMPORT_FILE_BYTES) throw new Error("External session file is too large to import.");
			return parseGeminiDocument(await readFile(realPath, "utf8"));
		}
		return parseExternalSessionLines(source, await readLines(realPath));
	}

	/**
	 * 把归一化消息落成 Centfox 原生会话。原项目目录还在就注册为项目并落到
	 * 该项目的会话分片（侧栏项目下可见、可续聊）；目录已不存在则落默认
	 * 「对话」，标题与 custom 条目保留来源与原目录标注。
	 */
	private async publishImportedSession(input: {
		title: string;
		messages: readonly TransferMessage[];
		createdAt: number;
		projectDir?: string;
		sourceLabel: string;
		sourcePath?: string;
	}): Promise<{ sessionPath: string; cwd: string }> {
		const projectDir =
			input.projectDir && isAbsolute(input.projectDir) && (await isDirectory(input.projectDir))
				? resolve(input.projectDir)
				: undefined;
		const cwd = projectDir ?? DEFAULT_CONVERSATION_CWD;
		const sessionDir = projectDir ? codingAgentSessionShardPath(projectDir) : DEFAULT_CONVERSATION_SESSION_DIR;
		if (projectDir) await ensureProjectRegistered(projectDir);

		const entries: ConversationDocumentEntry[] = [];
		let parentId: string | null = null;
		const push = (entry: ConversationDocumentEntry): void => {
			entries.push(entry);
			parentId = entry.id;
		};
		push({
			type: "custom",
			id: randomUUID(),
			parentId: null,
			timestamp: new Date(input.createdAt).toISOString(),
			customType: "centfox.imported-session",
			data: {
				source: input.sourceLabel,
				...(input.sourcePath ? { sourcePath: input.sourcePath } : {}),
				...(input.projectDir ? { projectDir: input.projectDir } : {}),
			},
		});
		for (const message of input.messages) {
			push({
				type: "message",
				id: randomUUID(),
				parentId,
				timestamp: new Date(message.timestamp || input.createdAt).toISOString(),
				message: toStoredMessage(message),
			});
		}
		const result = await publishConversationSeed({
			targetRootDir: sessionDir,
			targetSessionId: randomUUID(),
			createdAt: input.createdAt,
			cwd,
			entries,
			activeLeafId: parentId,
			name: input.title,
		});
		emitConversationListChanged({
			cwd,
			sessionPath: result.targetPath,
			session: {
				id: result.targetSessionId,
				cwd,
				firstMessage: input.title,
				modifiedAt: Date.now(),
			},
		});
		return { sessionPath: result.targetPath, cwd };
	}

	async exportSession(sessionPath: string, format: SessionExportFormat): Promise<SessionExportResult | null> {
		const realPath = await assertOwnSessionPath(sessionPath);
		const own = await readOwnSession(realPath);
		if (own.messages.length === 0) throw new Error("This session has no messages to export.");
		const file = buildSessionExportFile({
			name: own.name,
			cwd: own.cwd,
			createdAt: own.createdAt,
			source: own.source,
			messages: own.messages,
			exportedAt: new Date().toISOString(),
		});
		const safeName = (own.name ?? "centfox-session").replace(/[\\/:*?"<>|]/g, "-").slice(0, 60) || "centfox-session";
		const target = await this.chooseSavePath(`${safeName}.${format === "markdown" ? "md" : "json"}`, format);
		if (!target) return null;
		const content = format === "markdown" ? renderSessionMarkdown(file) : `${JSON.stringify(file, null, "\t")}\n`;
		await writeFile(target, content, "utf8");
		return { path: target, format, messageCount: own.messages.length };
	}

	async importSessionFile(conflict: SessionImportConflictStrategy = "skip"): Promise<SessionFileImportResult | null> {
		const result = await this.importPackageFile(conflict);
		if (!result) return null;
		const first = result.results[0];
		if (!first || first.status === "failed") {
			throw new Error(first?.error ?? "Import failed.");
		}
		return {
			sessionPath: first.sessionPath as string,
			cwd: first.cwd as string,
			title: first.title,
			messageCount: first.messageCount ?? 0,
		};
	}

	/** 批量导出完整包：多会话 + 元数据，换机迁移用。 */
	async exportPackage(sessionPaths: readonly string[]): Promise<SessionPackageExportResult | null> {
		if (sessionPaths.length === 0) throw new Error("No sessions selected for export.");
		const sessions: PackageSessionEntry[] = [];
		for (const sessionPath of sessionPaths) {
			const own = await readOwnSession(await assertOwnSessionPath(sessionPath));
			if (own.messages.length === 0) continue;
			sessions.push({
				...(own.name ? { name: own.name } : {}),
				...(own.cwd ? { cwd: own.cwd } : {}),
				createdAt: own.createdAt,
				...(own.source ? { source: own.source } : {}),
				messageCount: own.messages.length,
				messages: own.messages,
			});
		}
		if (sessions.length === 0) throw new Error("Selected sessions have no messages to export.");
		const date = new Date().toISOString().slice(0, 10);
		const target = await this.chooseSavePath(`centfox-sessions-${date}.json`, "json");
		if (!target) return null;
		const pkg = buildSessionExportPackage({ sessions, exportedAt: new Date().toISOString() });
		await writeFile(target, `${JSON.stringify(pkg, null, "\t")}\n`, "utf8");
		return {
			path: target,
			sessionCount: sessions.length,
			messageCount: sessions.reduce((sum, session) => sum + session.messages.length, 0),
		};
	}

	/**
	 * 导入完整包（也兼容单会话导出文件）。内容指纹去重：同指纹已存在时
	 * 按冲突策略跳过或另存副本；逐会话失败不影响其余会话。
	 */
	async importPackageFile(
		conflict: SessionImportConflictStrategy = "skip",
	): Promise<SessionPackageImportResult | null> {
		const sourcePath = await this.chooseOpenPath();
		if (!sourcePath) return null;
		const info = await stat(sourcePath);
		if (!info.isFile() || info.size > MAX_IMPORT_FILE_BYTES) {
			throw new Error("Import file is too large or not a file.");
		}
		const text = await readFile(sourcePath, "utf8");
		let entries: PackageSessionEntry[];
		const pkg = parseSessionExportPackage(text);
		if (pkg.ok) {
			entries = pkg.pkg.sessions;
		} else {
			const single = parseSessionExportFile(text);
			if (!single.ok) throw new Error(`Invalid session export file (${single.code}).`);
			entries = [
				{
					...(single.file.session.name ? { name: single.file.session.name } : {}),
					...(single.file.session.cwd ? { cwd: single.file.session.cwd } : {}),
					createdAt: single.file.session.createdAt,
					...(single.file.session.source ? { source: single.file.session.source } : {}),
					messageCount: single.file.messages.length,
					messages: single.file.messages,
				},
			];
		}
		const ledger = await this.readLedger();
		const results: SessionPackageImportItemResult[] = [];
		for (const entry of entries) {
			const title = entry.name ?? "Imported session";
			try {
				const fingerprint = sessionFingerprint(entry.messages);
				const existing = ledger.fingerprints[fingerprint];
				if (conflict === "skip" && existing && (await pathExists(existing.sessionPath))) {
					results.push({
						title,
						status: "duplicate",
						sessionPath: existing.sessionPath,
						cwd: existing.cwd,
						messageCount: entry.messages.length,
					});
					continue;
				}
				const published = await this.publishImportedSession({
					title,
					messages: entry.messages,
					createdAt: entry.createdAt || Date.now(),
					projectDir: entry.cwd,
					sourceLabel: entry.source ?? "centfox-export",
				});
				ledger.fingerprints[fingerprint] = {
					sessionPath: published.sessionPath,
					cwd: published.cwd,
					title,
					importedAt: Date.now(),
				};
				results.push({
					title,
					status: "imported",
					sessionPath: published.sessionPath,
					cwd: published.cwd,
					messageCount: entry.messages.length,
				});
			} catch (error) {
				results.push({
					title,
					status: "failed",
					error: error instanceof Error ? error.message : String(error),
				});
			}
		}
		await this.writeLedger(ledger);
		return {
			results,
			importedCount: results.filter((r) => r.status === "imported").length,
			duplicateCount: results.filter((r) => r.status === "duplicate").length,
			failedCount: results.filter((r) => r.status === "failed").length,
		};
	}

	private async readLedger(): Promise<ImportLedger> {
		try {
			const raw = JSON.parse(await readFile(this.ledgerPath, "utf8")) as unknown;
			if (isRecord(raw)) {
				return {
					version: 1,
					imports: parseLedgerEntries(raw.imports),
					fingerprints: parseLedgerEntries(raw.fingerprints),
				};
			}
		} catch {
			// 台账缺失/损坏按空处理：最坏是重复导入提示失效，不阻断功能。
		}
		return { version: 1, imports: {}, fingerprints: {} };
	}

	private async writeLedger(ledger: ImportLedger): Promise<void> {
		await mkdir(dirname(this.ledgerPath), { recursive: true });
		await writeFile(this.ledgerPath, `${JSON.stringify(ledger, null, "\t")}\n`, "utf8");
	}
}

let sharedService: SessionTransferService | undefined;
export function getSessionTransferService(): SessionTransferService {
	sharedService ??= new SessionTransferService();
	return sharedService;
}

function parseLedgerEntries(raw: unknown): Record<string, ImportLedgerEntry> {
	const entries: Record<string, ImportLedgerEntry> = {};
	if (!isRecord(raw)) return entries;
	for (const [key, value] of Object.entries(raw)) {
		if (isRecord(value) && typeof value.sessionPath === "string" && typeof value.cwd === "string") {
			entries[key] = {
				sessionPath: value.sessionPath,
				cwd: value.cwd,
				title: typeof value.title === "string" ? value.title : key,
				importedAt: typeof value.importedAt === "number" ? value.importedAt : 0,
			};
		}
	}
	return entries;
}

/** 内容指纹：归一化消息的稳定哈希，跨机/跨格式同内容判重。 */
export function sessionFingerprint(messages: readonly TransferMessage[]): string {
	const normalized = messages.map((message) => {
		if (message.role === "user") {
			return { role: message.role, content: message.content };
		}
		if (message.role === "assistant") return { role: message.role, content: message.content };
		return { role: message.role, toolName: message.toolName, content: message.content, isError: message.isError };
	});
	return createHash("sha256").update(JSON.stringify(normalized)).digest("hex");
}

/** TransferMessage → 落盘消息（assistant 补零 usage，满足原生 schema）。 */
function toStoredMessage(message: TransferMessage): unknown {
	if (message.role !== "assistant") return message;
	return {
		...message,
		usage: {
			input: 0,
			output: 0,
			cacheRead: 0,
			cacheWrite: 0,
			totalTokens: 0,
			cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
		},
	};
}

interface OwnSession {
	name?: string;
	cwd?: string;
	createdAt: number;
	source?: string;
	messages: TransferMessage[];
}

async function readOwnSession(sessionPath: string): Promise<OwnSession> {
	const nativeReader = new FileConversationRuntimeSessionFileHistoryReader();
	if (await nativeReader.canRead(sessionPath)) {
		const { history } = await nativeReader.readAsync(sessionPath);
		const messages = history
			.filter((entry) => entry.type === "message")
			.map((entry) => normalizeTransferMessage((entry as { message: unknown }).message))
			.filter((m): m is TransferMessage => m !== undefined);
		const header = await readFirstLineJson(sessionPath);
		const source = history.find(
			(entry) => entry.type === "custom_marker" && entry.customType === "centfox.imported-session",
		) as { details?: unknown } | undefined;
		return {
			cwd: typeof header?.cwd === "string" ? header.cwd : undefined,
			createdAt: typeof header?.createdAt === "number" ? header.createdAt : (messages[0]?.timestamp ?? Date.now()),
			source:
				isRecord(source?.details) && typeof source.details.source === "string" ? source.details.source : undefined,
			messages,
		};
	}
	const document = parseLegacySessionDocument(await readFile(sessionPath, "utf8"));
	const messages = document.entries
		.filter((entry) => entry.type === "message")
		.map((entry) => normalizeTransferMessage((entry as { message: unknown }).message))
		.filter((m): m is TransferMessage => m !== undefined);
	return {
		name: document.name,
		cwd: document.identity.cwd,
		createdAt: document.identity.createdAt,
		messages,
	};
}

async function readFirstLineJson(path: string): Promise<Record<string, unknown> | undefined> {
	try {
		const text = await readFile(path, "utf8");
		const first = text.slice(0, text.indexOf("\n") || text.length);
		const parsed = JSON.parse(first) as unknown;
		return isRecord(parsed) ? parsed : undefined;
	} catch {
		return undefined;
	}
}

/** 导出只允许读已知会话根目录内的 .jsonl，防渲染层传任意路径读文件。 */
async function assertOwnSessionPath(sessionPath: string): Promise<string> {
	if (!isAbsolute(sessionPath) || !sessionPath.toLowerCase().endsWith(".jsonl")) {
		throw new Error("Invalid session path.");
	}
	const resolved = resolve(sessionPath);
	const roots = [
		...resolveDesktopRuntimeSessionRoots().map((root) => resolve(root.sessionDir)),
		join(getCentfoxHomePath(), "agent", "sessions"),
	];
	const inside = roots.some((root) => {
		const rel = relative(root, resolved);
		return rel.length > 0 && !rel.startsWith("..") && !isAbsolute(rel);
	});
	if (!inside) throw new Error("Session path is outside known session directories.");
	const info = await stat(resolved);
	if (!info.isFile()) throw new Error("Session path is not a file.");
	return resolved;
}

async function ensureProjectRegistered(projectDir: string): Promise<void> {
	const config = readConfigSync();
	const known = [...config.projects, ...config.archivedProjects].some((entry) => resolve(entry.path) === projectDir);
	if (known) return;
	await updateDesktopConfig((current) => {
		if ([...current.projects, ...current.archivedProjects].some((entry) => resolve(entry.path) === projectDir)) {
			return current;
		}
		return { ...current, projects: [...current.projects, { path: projectDir, name: basename(projectDir) }] };
	});
}

async function readLines(path: string): Promise<string[]> {
	const info = await stat(path);
	if (info.size > MAX_IMPORT_FILE_BYTES) throw new Error("External session file is too large to import.");
	return (await readFile(path, "utf8")).split("\n");
}

function previewText(message: TransferMessage): string {
	const text =
		message.role === "user" && typeof message.content === "string"
			? message.content
			: (message.content as { type: string; text?: string; thinking?: string; name?: string }[])
					.map((block) => block.text ?? block.thinking ?? (block.name ? `[tool: ${block.name}]` : ""))
					.filter(Boolean)
					.join("\n");
	return text.length > PREVIEW_TEXT_LIMIT ? `${text.slice(0, PREVIEW_TEXT_LIMIT)}…` : text;
}

async function pathExists(path: string): Promise<boolean> {
	try {
		await stat(path);
		return true;
	} catch {
		return false;
	}
}

async function isDirectory(path: string): Promise<boolean> {
	try {
		return (await stat(path)).isDirectory();
	} catch {
		return false;
	}
}

async function defaultChooseSavePath(defaultName: string, format: SessionExportFormat): Promise<string | null> {
	const result = await dialog.showSaveDialog({
		title: "Export Session",
		defaultPath: defaultName,
		filters:
			format === "markdown" ? [{ name: "Markdown", extensions: ["md"] }] : [{ name: "JSON", extensions: ["json"] }],
	});
	return result.canceled || !result.filePath ? null : result.filePath;
}

async function defaultChooseOpenPath(): Promise<string | null> {
	const result = await dialog.showOpenDialog({
		properties: ["openFile"],
		title: "Import Session",
		filters: [{ name: "JSON", extensions: ["json"] }],
	});
	return result.canceled || result.filePaths.length === 0 ? null : (result.filePaths[0] as string);
}
