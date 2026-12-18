/**
 * 内容创作（短剧工作台）纯逻辑：项目/分镜模型、SRT 时间轴、逐镜提示词与
 * ffmpeg 合成脚本导出、本地存储的宽松解析。无 React / IPC 依赖，可单测。
 *
 * 视频生成衔接边界：渲染层没有直接调用 video-gen 插件的接口——该插件只在
 * 会话里注册 `generate_video` Agent 工具与输入区「视频模式」动作。所以这里
 * 只负责把单镜拼成一条可直接发送的会话草稿（见 buildShotVideoPrompt），
 * 由连接层预填新会话；真正生成走会话内的工具与已配置的视频服务。
 */

export interface StudioShot {
	readonly id: string;
	/** 场号，如 "S1" / "1-3"；留空时导出按顺序补 S<n>。 */
	readonly scene: string;
	/** 画面提示词（喂给视频模型的那段）。 */
	readonly prompt: string;
	/** 台词 / 字幕文本；空则该镜不产生字幕条，但仍占时长。 */
	readonly dialogue: string;
	readonly durationSec: number;
}

export interface StudioProject {
	readonly id: string;
	readonly title: string;
	/** 剧本 Markdown 原文。 */
	readonly script: string;
	readonly shots: readonly StudioShot[];
	readonly createdAt: number;
	readonly updatedAt: number;
}

export const STUDIO_STORAGE_KEY = "centfox-content-studio-v1";
export const DEFAULT_SHOT_DURATION_SEC = 15;
export const MIN_SHOT_DURATION_SEC = 1;
export const MAX_SHOT_DURATION_SEC = 120;

export interface StudioStorage {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
}

function newId(prefix: string): string {
	const random =
		typeof crypto !== "undefined" && "randomUUID" in crypto
			? crypto.randomUUID()
			: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
	return `${prefix}-${random}`;
}

export function normalizeDurationSec(value: number): number {
	if (!Number.isFinite(value)) return DEFAULT_SHOT_DURATION_SEC;
	const rounded = Math.round(value * 10) / 10;
	return Math.min(MAX_SHOT_DURATION_SEC, Math.max(MIN_SHOT_DURATION_SEC, rounded));
}

export function createShot(partial: Partial<Omit<StudioShot, "id">> = {}): StudioShot {
	return {
		id: newId("shot"),
		scene: partial.scene ?? "",
		prompt: partial.prompt ?? "",
		dialogue: partial.dialogue ?? "",
		durationSec: normalizeDurationSec(partial.durationSec ?? DEFAULT_SHOT_DURATION_SEC),
	};
}

export function createProject(title: string, now: number = Date.now()): StudioProject {
	return {
		id: newId("project"),
		title: title.trim(),
		script: "",
		shots: [createShot({ scene: "S1" })],
		createdAt: now,
		updatedAt: now,
	};
}

function touch(project: StudioProject, patch: Partial<StudioProject>, now: number): StudioProject {
	return { ...project, ...patch, updatedAt: now };
}

export function updateProject(
	project: StudioProject,
	patch: Partial<Pick<StudioProject, "title" | "script">>,
	now: number = Date.now(),
): StudioProject {
	return touch(project, patch, now);
}

export function addShot(project: StudioProject, now: number = Date.now()): StudioProject {
	const shot = createShot({ scene: `S${project.shots.length + 1}` });
	return touch(project, { shots: [...project.shots, shot] }, now);
}

export function updateShot(
	project: StudioProject,
	shotId: string,
	patch: Partial<Omit<StudioShot, "id">>,
	now: number = Date.now(),
): StudioProject {
	return touch(
		project,
		{
			shots: project.shots.map((shot) =>
				shot.id === shotId
					? {
							...shot,
							...patch,
							durationSec: normalizeDurationSec(patch.durationSec ?? shot.durationSec),
						}
					: shot,
			),
		},
		now,
	);
}

export function removeShot(project: StudioProject, shotId: string, now: number = Date.now()): StudioProject {
	return touch(project, { shots: project.shots.filter((shot) => shot.id !== shotId) }, now);
}

/** 把分镜上移/下移一位；越界原样返回。 */
export function moveShot(
	project: StudioProject,
	shotId: string,
	direction: -1 | 1,
	now: number = Date.now(),
): StudioProject {
	const index = project.shots.findIndex((shot) => shot.id === shotId);
	const target = index + direction;
	if (index < 0 || target < 0 || target >= project.shots.length) return project;
	const shots = [...project.shots];
	const [moved] = shots.splice(index, 1);
	shots.splice(target, 0, moved);
	return touch(project, { shots }, now);
}

export function totalDurationSec(project: StudioProject): number {
	return project.shots.reduce((sum, shot) => sum + normalizeDurationSec(shot.durationSec), 0);
}

/** 场号展示值：用户填了用用户的，没填按顺序 S<n>。 */
export function shotSceneLabel(shot: StudioShot, index: number): string {
	return shot.scene.trim() || `S${index + 1}`;
}

/** 合成时约定的逐镜片段文件名，与 build.sh / 会话草稿共用同一口径。 */
export function shotClipFileName(index: number): string {
	return `clips/s${index + 1}.mp4`;
}

function formatSrtTimestamp(totalSec: number): string {
	const totalMs = Math.round(totalSec * 1000);
	const ms = totalMs % 1000;
	const totalWholeSec = Math.floor(totalMs / 1000);
	const sec = totalWholeSec % 60;
	const min = Math.floor(totalWholeSec / 60) % 60;
	const hour = Math.floor(totalWholeSec / 3600);
	const pad = (value: number, width: number) => String(value).padStart(width, "0");
	return `${pad(hour, 2)}:${pad(min, 2)}:${pad(sec, 2)},${pad(ms, 3)}`;
}

/**
 * 按分镜顺序与时长生成 SRT：每镜占 [累计, 累计+时长)，有台词才出字幕条，
 * 无台词的镜只推进时间轴。字幕序号只数实际输出的条目。
 */
export function buildSrt(project: StudioProject): string {
	const cues: string[] = [];
	let cursor = 0;
	for (const shot of project.shots) {
		const duration = normalizeDurationSec(shot.durationSec);
		const text = shot.dialogue.trim();
		if (text) {
			cues.push(
				`${cues.length + 1}\n${formatSrtTimestamp(cursor)} --> ${formatSrtTimestamp(cursor + duration)}\n${text}`,
			);
		}
		cursor += duration;
	}
	return cues.length ? `${cues.join("\n\n")}\n` : "";
}

export interface StudioExportLabels {
	readonly promptsTitle: string;
	readonly duration: string;
	readonly prompt: string;
	readonly dialogue: string;
	readonly clip: string;
}

/** 逐镜提示词 Markdown：每镜一段，含场号/时长/片段文件/画面提示词/台词。 */
export function buildPromptsMarkdown(project: StudioProject, labels: StudioExportLabels): string {
	const lines: string[] = [`# ${project.title.trim() || labels.promptsTitle}`, ""];
	project.shots.forEach((shot, index) => {
		lines.push(`## ${shotSceneLabel(shot, index)}`, "");
		lines.push(`- ${labels.duration}: ${normalizeDurationSec(shot.durationSec)}s`);
		lines.push(`- ${labels.clip}: \`${shotClipFileName(index)}\``, "");
		lines.push(`### ${labels.prompt}`, "", shot.prompt.trim(), "");
		if (shot.dialogue.trim()) {
			lines.push(`### ${labels.dialogue}`, "", shot.dialogue.trim(), "");
		}
	});
	return `${lines.join("\n").trimEnd()}\n`;
}

/**
 * ffmpeg 合成脚本（只生成文本供复制/导出，不在本机执行）：
 * 按分镜顺序 concat clips/s<n>.mp4，有 subtitles.srt 时再烧录字幕出 final.mp4。
 */
export function buildFfmpegScript(project: StudioProject): string {
	const clips = project.shots.map((_, index) => shotClipFileName(index));
	const listLines = clips.map((clip) => `file '${clip}'`).join("\n");
	return [
		"#!/usr/bin/env bash",
		"# Generated by Centfox Content Studio. Run from the project folder that",
		"# contains clips/, subtitles.srt and this script. Requires ffmpeg.",
		"set -euo pipefail",
		'cd "$(dirname "$0")"',
		"",
		"cat > concat-list.txt <<'EOF'",
		listLines,
		"EOF",
		"",
		"ffmpeg -y -f concat -safe 0 -i concat-list.txt -c copy merged.mp4",
		"if [ -f subtitles.srt ]; then",
		'  ffmpeg -y -i merged.mp4 -vf "subtitles=subtitles.srt" -c:a copy final.mp4',
		"else",
		"  cp merged.mp4 final.mp4",
		"fi",
		'echo "Done: final.mp4"',
		"",
	].join("\n");
}

export interface ShotVideoPromptLabels {
	readonly instruction: string;
	readonly scene: string;
	readonly duration: string;
	readonly dialogue: string;
	readonly modelHint: string;
}

/**
 * 单镜「生成视频」的会话草稿：明确要求 Agent 用 video-gen 插件的
 * generate_video 工具生成，并把片段落到 clips/s<n>.mp4 与合成脚本对齐。
 */
export function buildShotVideoPrompt(
	project: StudioProject,
	shot: StudioShot,
	index: number,
	labels: ShotVideoPromptLabels,
): string {
	const lines = [
		labels.instruction,
		"",
		`${labels.scene}: ${shotSceneLabel(shot, index)} (${project.title.trim()})`,
		`${labels.duration}: ${normalizeDurationSec(shot.durationSec)}s`,
		"",
		shot.prompt.trim(),
	];
	if (shot.dialogue.trim()) {
		lines.push("", `${labels.dialogue}: ${shot.dialogue.trim()}`);
	}
	lines.push("", labels.modelHint.replace("{{clip}}", shotClipFileName(index)));
	return lines.join("\n");
}

// ─── 本地存储 ────────────────────────────────────────────────────────────────

function parseShot(raw: unknown): StudioShot | null {
	if (raw == null || typeof raw !== "object") return null;
	const record = raw as Record<string, unknown>;
	if (typeof record.id !== "string" || !record.id) return null;
	return {
		id: record.id,
		scene: typeof record.scene === "string" ? record.scene : "",
		prompt: typeof record.prompt === "string" ? record.prompt : "",
		dialogue: typeof record.dialogue === "string" ? record.dialogue : "",
		durationSec: normalizeDurationSec(
			typeof record.durationSec === "number" ? record.durationSec : DEFAULT_SHOT_DURATION_SEC,
		),
	};
}

function parseProject(raw: unknown): StudioProject | null {
	if (raw == null || typeof raw !== "object") return null;
	const record = raw as Record<string, unknown>;
	if (typeof record.id !== "string" || !record.id) return null;
	const shots = Array.isArray(record.shots)
		? record.shots.map(parseShot).filter((shot): shot is StudioShot => shot !== null)
		: [];
	return {
		id: record.id,
		title: typeof record.title === "string" ? record.title : "",
		script: typeof record.script === "string" ? record.script : "",
		shots,
		createdAt: typeof record.createdAt === "number" ? record.createdAt : 0,
		updatedAt: typeof record.updatedAt === "number" ? record.updatedAt : 0,
	};
}

/** 宽松解析持久化内容；形状不对的条目丢弃，绝不抛错。 */
export function parseStudioProjects(raw: unknown): StudioProject[] {
	if (!Array.isArray(raw)) return [];
	return raw.map(parseProject).filter((project): project is StudioProject => project !== null);
}

export function loadStudioProjects(storage: StudioStorage): StudioProject[] {
	try {
		const raw = storage.getItem(STUDIO_STORAGE_KEY);
		return raw ? parseStudioProjects(JSON.parse(raw) as unknown) : [];
	} catch {
		return [];
	}
}

export function saveStudioProjects(storage: StudioStorage, projects: readonly StudioProject[]): void {
	try {
		storage.setItem(STUDIO_STORAGE_KEY, JSON.stringify(projects));
	} catch {
		// 配额不足 / 隐私模式：内存态仍可用，只是重启不保留。
	}
}
