import { type Dirent, open, readdir, realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, isAbsolute, join, relative, resolve } from "node:path";
import type { ExternalSessionMeta, ExternalSessionSource } from "../../../shared/session-transfer.js";
import { extractExternalSessionMeta } from "./external-session-parser.js";

/**
 * 本机外部 Agent 会话扫描：只读、并行、头尾读取。
 *
 * 扫描根固定为 Claude Code `~/.claude/projects` 与 Codex `~/.codex/sessions`
 * （测试可注入）。文件只读头 512KB + 尾 64KB 取标题/项目/时间，消息数按
 * 头部样本密度估算——全量解析留到用户勾选导入时，避免扫描拖慢设置页。
 */

export interface ExternalSessionRoots {
	claudeProjectsDir: string;
	codexSessionsDir: string;
}

export function defaultExternalSessionRoots(home: string = homedir()): ExternalSessionRoots {
	return {
		claudeProjectsDir: join(home, ".claude", "projects"),
		codexSessionsDir: join(home, ".codex", "sessions"),
	};
}

export function rootForSource(roots: ExternalSessionRoots, source: ExternalSessionSource): string {
	return source === "claude-code" ? roots.claudeProjectsDir : roots.codexSessionsDir;
}

const HEAD_BYTES = 512 * 1024;
const TAIL_BYTES = 64 * 1024;
const MAX_FILES_PER_SOURCE = 2000;
const SCAN_CONCURRENCY = 8;

export async function scanExternalSessions(
	roots: ExternalSessionRoots,
	alreadyImportedKeys: ReadonlySet<string>,
): Promise<ExternalSessionMeta[]> {
	const [claude, codex] = await Promise.all([
		scanSource("claude-code", roots.claudeProjectsDir, alreadyImportedKeys),
		scanSource("codex", roots.codexSessionsDir, alreadyImportedKeys),
	]);
	return [...claude, ...codex].sort((a, b) => b.updatedAt - a.updatedAt);
}

async function scanSource(
	source: ExternalSessionSource,
	root: string,
	alreadyImportedKeys: ReadonlySet<string>,
): Promise<ExternalSessionMeta[]> {
	const files = await collectJsonlFiles(root);
	const metas: ExternalSessionMeta[] = [];
	let index = 0;
	async function worker(): Promise<void> {
		while (index < files.length) {
			const file = files[index++] as string;
			const meta = await readMeta(source, file, alreadyImportedKeys).catch(() => undefined);
			if (meta) metas.push(meta);
		}
	}
	await Promise.all(Array.from({ length: Math.min(SCAN_CONCURRENCY, files.length) }, () => worker()));
	return metas;
}

async function collectJsonlFiles(root: string): Promise<string[]> {
	const files: string[] = [];
	async function walk(dir: string): Promise<void> {
		if (files.length >= MAX_FILES_PER_SOURCE) return;
		let entries: Dirent[];
		try {
			entries = await readdir(dir, { withFileTypes: true });
		} catch {
			return;
		}
		for (const entry of entries) {
			if (files.length >= MAX_FILES_PER_SOURCE) return;
			const path = join(dir, entry.name);
			if (entry.isDirectory()) await walk(path);
			else if (entry.isFile() && entry.name.toLowerCase().endsWith(".jsonl")) files.push(path);
		}
	}
	await walk(root);
	return files;
}

async function readMeta(
	source: ExternalSessionSource,
	filePath: string,
	alreadyImportedKeys: ReadonlySet<string>,
): Promise<ExternalSessionMeta | undefined> {
	const info = await stat(filePath);
	if (!info.isFile() || info.size === 0) return undefined;
	const { headLines, tailLines, headBytes } = await readHeadTailLines(filePath, info.size);
	const extracted = extractExternalSessionMeta(source, headLines, tailLines);
	const sourceSessionId = extracted.sourceSessionId ?? basename(filePath).replace(/\.jsonl$/i, "");
	// 头部样本估算总消息数：样本覆盖全文件时即为精确值。
	const ratio = headBytes > 0 ? Math.min(1, headBytes / info.size) : 1;
	const messageCount = ratio >= 1 ? extracted.sampledMessageCount : Math.round(extracted.sampledMessageCount / ratio);
	if (messageCount === 0 && extracted.sampledMessageCount === 0) return undefined;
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
 * 导入/预览前的路径安全校验：必须是对应扫描根内的 .jsonl 文件，
 * 且 realpath 解析后仍在根内（防符号链接逃逸）。返回真实路径。
 */
export async function assertExternalSessionPath(
	roots: ExternalSessionRoots,
	source: ExternalSessionSource,
	sourcePath: string,
): Promise<string> {
	if (!isAbsolute(sourcePath) || !sourcePath.toLowerCase().endsWith(".jsonl")) {
		throw new Error("Invalid external session path.");
	}
	const root = rootForSource(roots, source);
	const [realRoot, realFile] = await Promise.all([realpath(root), realpath(sourcePath)]);
	const rel = relative(realRoot, realFile);
	if (!rel || rel.startsWith("..") || isAbsolute(rel)) {
		throw new Error("External session path is outside the scan root.");
	}
	const info = await stat(realFile);
	if (!info.isFile()) throw new Error("External session path is not a file.");
	return resolve(realFile);
}
