import type { Dirent } from "node:fs";
import { open, readdir, readFile, realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { type ExternalSessionMeta, type ExternalSessionSource, isRecord } from "../../../shared/session-transfer.js";
import { extractExternalSessionMeta, parseGeminiDocument } from "./external-session-parser.js";
import { scanOpenCodeSessions } from "./opencode-session-reader.js";

/**
 * 本机外部 Agent 会话扫描：五家并行、只读、头尾读取。
 *
 * - Claude Code `~/.claude/projects` 下 JSONL
 * - Codex `~/.codex/sessions` 下 JSONL
 * - Gemini CLI `~/.gemini/tmp/<project>/chats/session-*` JSONL/JSON
 * - OpenCode `$XDG_DATA_HOME/opencode/opencode.db`（SQLite 只读）
 * - OpenClaw `~/.openclaw agents sessions JSONL`
 *
 * JSONL 只读头 512KB + 尾 64KB 取标题/项目/时间，消息数按头部样本
 * 密度估算——全量解析留到用户勾选导入时，避免扫描拖慢设置页。
 */

export interface ExternalSessionRoots {
	claudeProjectsDir: string;
	codexSessionsDir: string;
	geminiTmpDir: string;
	opencodeDbPath: string;
	openclawAgentsDirs: string[];
}

export function defaultExternalSessionRoots(
	home: string = homedir(),
	env: NodeJS.ProcessEnv = process.env,
): ExternalSessionRoots {
	const xdgData =
		env.XDG_DATA_HOME && isAbsolute(env.XDG_DATA_HOME) ? env.XDG_DATA_HOME : join(home, ".local", "share");
	const opencodeDir = join(xdgData, "opencode");
	const opencodeDb = env.OPENCODE_DB
		? isAbsolute(env.OPENCODE_DB)
			? env.OPENCODE_DB
			: join(opencodeDir, env.OPENCODE_DB)
		: join(opencodeDir, "opencode.db");
	return {
		claudeProjectsDir: join(home, ".claude", "projects"),
		codexSessionsDir: join(home, ".codex", "sessions"),
		geminiTmpDir: join(home, ".gemini", "tmp"),
		opencodeDbPath: opencodeDb,
		openclawAgentsDirs: [join(home, ".openclaw", "agents"), join(home, ".openclaw", "state", "agents")],
	};
}

function rootsForSource(roots: ExternalSessionRoots, source: ExternalSessionSource): string[] {
	switch (source) {
		case "claude-code":
			return [roots.claudeProjectsDir];
		case "codex":
			return [roots.codexSessionsDir];
		case "gemini-cli":
			return [roots.geminiTmpDir];
		case "opencode":
			return [dirname(roots.opencodeDbPath)];
		case "openclaw":
			return roots.openclawAgentsDirs;
	}
}

const HEAD_BYTES = 512 * 1024;
const TAIL_BYTES = 64 * 1024;
const MAX_FILES_PER_SOURCE = 2000;
const SCAN_CONCURRENCY = 8;

export async function scanExternalSessions(
	roots: ExternalSessionRoots,
	alreadyImportedKeys: ReadonlySet<string>,
): Promise<ExternalSessionMeta[]> {
	const groups = await Promise.all([
		scanJsonlSource("claude-code", [roots.claudeProjectsDir], alreadyImportedKeys),
		scanJsonlSource("codex", [roots.codexSessionsDir], alreadyImportedKeys),
		scanGemini(roots.geminiTmpDir, alreadyImportedKeys),
		scanOpenCode(roots.opencodeDbPath, alreadyImportedKeys),
		scanJsonlSource("openclaw", roots.openclawAgentsDirs, alreadyImportedKeys),
	]);
	// OpenClaw 新旧两个根可能指向同一批会话，按 id 去重保留更新的一份。
	const byId = new Map<string, ExternalSessionMeta>();
	for (const meta of groups.flat()) {
		const existing = byId.get(meta.id);
		if (!existing || meta.updatedAt > existing.updatedAt) byId.set(meta.id, meta);
	}
	return [...byId.values()].sort((a, b) => b.updatedAt - a.updatedAt);
}

async function scanJsonlSource(
	source: ExternalSessionSource,
	roots: string[],
	alreadyImportedKeys: ReadonlySet<string>,
): Promise<ExternalSessionMeta[]> {
	const files = (await Promise.all(roots.map((root) => collectJsonlFiles(root)))).flat();
	return mapConcurrent(files, (file) => readMeta(source, file, alreadyImportedKeys));
}

async function scanGemini(tmpDir: string, alreadyImportedKeys: ReadonlySet<string>): Promise<ExternalSessionMeta[]> {
	const projectDirs = await listDirs(tmpDir);
	const slugToPath = await readGeminiProjectMap(dirname(tmpDir));
	const jobs: { file: string; projectDir?: string }[] = [];
	for (const projectDir of projectDirs) {
		const chatsDir = join(projectDir, "chats");
		const slug = basename(projectDir);
		const resolvedProject = (await readProjectRootMarker(projectDir)) ?? slugToPath.get(slug);
		for (const entry of await listEntries(chatsDir)) {
			if (!entry.isFile()) continue;
			if (!/^session-.*\.(jsonl|json)$/i.test(entry.name)) continue;
			jobs.push({ file: join(chatsDir, entry.name), projectDir: resolvedProject });
			if (jobs.length >= MAX_FILES_PER_SOURCE) break;
		}
	}
	return mapConcurrent(jobs, async ({ file, projectDir }) => {
		const meta = await readMeta("gemini-cli", file, alreadyImportedKeys);
		if (meta && projectDir && !meta.projectDir) return { ...meta, projectDir };
		return meta;
	});
}

async function scanOpenCode(dbPath: string, alreadyImportedKeys: ReadonlySet<string>): Promise<ExternalSessionMeta[]> {
	try {
		const sessions = await scanOpenCodeSessions(dbPath);
		return sessions.map((session) => {
			const id = `opencode:${session.sourceSessionId}`;
			return {
				id,
				source: "opencode" as const,
				sourceSessionId: session.sourceSessionId,
				sourcePath: dbPath,
				title: session.title,
				...(session.projectDir ? { projectDir: session.projectDir } : {}),
				createdAt: session.createdAt,
				updatedAt: session.updatedAt,
				messageCount: session.messageCount,
				sizeBytes: session.sizeBytes,
				alreadyImported: alreadyImportedKeys.has(id),
			};
		});
	} catch {
		return [];
	}
}

async function mapConcurrent<T>(
	items: readonly T[],
	fn: (item: T) => Promise<ExternalSessionMeta | undefined>,
): Promise<ExternalSessionMeta[]> {
	const metas: ExternalSessionMeta[] = [];
	let index = 0;
	async function worker(): Promise<void> {
		while (index < items.length) {
			const item = items[index++] as T;
			const meta = await fn(item).catch(() => undefined);
			if (meta) metas.push(meta);
		}
	}
	await Promise.all(Array.from({ length: Math.min(SCAN_CONCURRENCY, items.length) }, () => worker()));
	return metas;
}

async function collectJsonlFiles(root: string): Promise<string[]> {
	const files: string[] = [];
	async function walk(dir: string): Promise<void> {
		if (files.length >= MAX_FILES_PER_SOURCE) return;
		for (const entry of await listEntries(dir)) {
			if (files.length >= MAX_FILES_PER_SOURCE) return;
			const path = join(dir, entry.name);
			if (entry.isDirectory()) await walk(path);
			else if (entry.isFile() && entry.name.toLowerCase().endsWith(".jsonl") && !entry.name.includes(".deleted.")) {
				files.push(path);
			}
		}
	}
	await walk(root);
	return files;
}

async function listEntries(dir: string): Promise<Dirent[]> {
	try {
		return await readdir(dir, { withFileTypes: true });
	} catch {
		return [];
	}
}

async function listDirs(dir: string): Promise<string[]> {
	return (await listEntries(dir)).filter((entry) => entry.isDirectory()).map((entry) => join(dir, entry.name));
}

async function readProjectRootMarker(projectDir: string): Promise<string | undefined> {
	try {
		const text = (await readFile(join(projectDir, ".project_root"), "utf8")).trim();
		return text && isAbsolute(text) ? text : undefined;
	} catch {
		return undefined;
	}
}

/** ~/.gemini/projects.json：{projects: {<path>: <slug>}}，反查 slug→path。 */
async function readGeminiProjectMap(geminiDir: string): Promise<Map<string, string>> {
	const map = new Map<string, string>();
	try {
		const raw = JSON.parse(await readFile(join(geminiDir, "projects.json"), "utf8")) as unknown;
		const projects = isRecord(raw) && isRecord(raw.projects) ? raw.projects : isRecord(raw) ? raw : {};
		for (const [path, slug] of Object.entries(projects)) {
			if (typeof slug === "string" && isAbsolute(path)) map.set(slug, path);
		}
	} catch {
		// 无映射时 projectDir 缺省，导入落默认对话。
	}
	return map;
}

async function readMeta(
	source: ExternalSessionSource,
	filePath: string,
	alreadyImportedKeys: ReadonlySet<string>,
): Promise<ExternalSessionMeta | undefined> {
	const info = await stat(filePath);
	if (!info.isFile() || info.size === 0) return undefined;
	let extracted: ReturnType<typeof extractExternalSessionMeta>;
	let messageCount: number;
	if (source === "gemini-cli" && filePath.toLowerCase().endsWith(".json")) {
		if (info.size > 16 * 1024 * 1024) return undefined;
		const parsed = parseGeminiDocument(await readFile(filePath, "utf8"));
		extracted = { ...parsed, sampledMessageCount: parsed.messages.length, sampledLineCount: 0 };
		messageCount = parsed.messages.length;
	} else {
		const { headLines, tailLines, headBytes } = await readHeadTailLines(filePath, info.size);
		extracted = extractExternalSessionMeta(source, headLines, tailLines);
		// 头部样本估算总消息数：样本覆盖全文件时即为精确值。
		const ratio = headBytes > 0 ? Math.min(1, headBytes / info.size) : 1;
		messageCount = ratio >= 1 ? extracted.sampledMessageCount : Math.round(extracted.sampledMessageCount / ratio);
	}
	if (messageCount === 0 && extracted.sampledMessageCount === 0) return undefined;
	const sourceSessionId = extracted.sourceSessionId ?? basename(filePath).replace(/\.(jsonl|json)$/i, "");
	const id = `${source}:${sourceSessionId}`;
	return {
		id,
		source,
		sourceSessionId,
		sourcePath: filePath,
		title: extracted.title ?? sourceSessionId,
		...(extracted.projectDir ? { projectDir: extracted.projectDir } : {}),
		createdAt: extracted.createdAt ?? Math.round(info.birthtimeMs || info.mtimeMs),
		updatedAt: Math.round(info.mtimeMs),
		messageCount,
		sizeBytes: info.size,
		alreadyImported: alreadyImportedKeys.has(id),
	};
}

async function readHeadTailLines(
	filePath: string,
	size: number,
): Promise<{ headLines: string[]; tailLines: string[]; headBytes: number }> {
	const handle = await open(filePath, "r");
	try {
		const headLength = Math.min(size, HEAD_BYTES);
		const headBuffer = Buffer.alloc(headLength);
		await handle.read(headBuffer, 0, headLength, 0);
		const headText = headBuffer.toString("utf8");
		const headLines = splitCompleteLines(headText, headLength < size);
		let tailLines: string[] = [];
		if (size > HEAD_BYTES) {
			const tailLength = Math.min(size - HEAD_BYTES, TAIL_BYTES);
			const tailBuffer = Buffer.alloc(tailLength);
			await handle.read(tailBuffer, 0, tailLength, size - tailLength);
			const tailText = tailBuffer.toString("utf8");
			// 尾部第一行大概率被截断，丢弃。
			tailLines = tailText
				.split("\n")
				.slice(1)
				.filter((line) => line.trim());
		}
		return { headLines, tailLines, headBytes: headLength };
	} finally {
		await handle.close();
	}
}

function splitCompleteLines(text: string, truncated: boolean): string[] {
	const lines = text.split("\n");
	if (truncated) lines.pop();
	return lines.filter((line) => line.trim());
}

/**
 * 导入/预览前的路径安全校验：必须落在对应来源扫描根内，且 realpath
 * 解析后仍在根内（防符号链接逃逸）。OpenCode 只允许数据库文件本身。
 * 返回真实路径。
 */
export async function assertExternalSessionPath(
	roots: ExternalSessionRoots,
	source: ExternalSessionSource,
	sourcePath: string,
): Promise<string> {
	if (!isAbsolute(sourcePath)) throw new Error("Invalid external session path.");
	if (source === "opencode") {
		const [realDb, realFile] = await Promise.all([realpath(roots.opencodeDbPath), realpath(sourcePath)]);
		if (realDb !== realFile) throw new Error("OpenCode path must be the database file.");
		return resolve(realFile);
	}
	const lower = sourcePath.toLowerCase();
	const allowed =
		source === "gemini-cli" ? lower.endsWith(".jsonl") || lower.endsWith(".json") : lower.endsWith(".jsonl");
	if (!allowed) throw new Error("Invalid external session path.");
	const realFile = await realpath(sourcePath);
	let inside = false;
	for (const root of rootsForSource(roots, source)) {
		try {
			const rel = relative(await realpath(root), realFile);
			if (rel && !rel.startsWith("..") && !isAbsolute(rel)) {
				inside = true;
				break;
			}
		} catch {
			// 根不存在则跳过。
		}
	}
	if (!inside) throw new Error("External session path is outside the scan root.");
	const info = await stat(realFile);
	if (!info.isFile()) throw new Error("External session path is not a file.");
	return resolve(realFile);
}
