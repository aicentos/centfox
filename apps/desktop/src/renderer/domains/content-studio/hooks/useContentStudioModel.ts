import { newSessionTarget } from "@shared/app-shell/new-session-route";
import { defaultConversationCwdAtom } from "@shared/store/atoms";
import { prefillNewSessionInputDraft } from "@shared/store/session-input-draft";
import { useNavigate } from "@tanstack/react-router";
import { useAtomValue } from "jotai";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
	addShot,
	buildFfmpegScript,
	buildPromptsMarkdown,
	buildShotVideoPrompt,
	buildSrt,
	createProject,
	loadStudioProjects,
	moveShot,
	removeShot,
	type StudioProject,
	type StudioShot,
	saveStudioProjects,
	totalDurationSec,
	updateProject,
	updateShot,
} from "../services/studio-model";

export interface ContentStudioModel {
	readonly projects: readonly StudioProject[];
	readonly selected: StudioProject | null;
	readonly srt: string;
	readonly promptsMarkdown: string;
	readonly buildScript: string;
	readonly totalDuration: number;
	/** 最近一次复制成功的导出项 key，用于按钮短暂反馈。 */
	readonly copiedKey: string | null;
	readonly actions: {
		createProject(): void;
		selectProject(id: string): void;
		deleteProject(id: string): void;
		updateSelected(patch: Partial<Pick<StudioProject, "title" | "script">>): void;
		addShot(): void;
		updateShot(shotId: string, patch: Partial<Omit<StudioShot, "id">>): void;
		removeShot(shotId: string): void;
		moveShot(shotId: string, direction: -1 | 1): void;
		copyText(key: string, text: string): void;
		downloadText(fileName: string, text: string): void;
		generateShotVideo(shot: StudioShot, index: number): void;
		openAgentSettings(): void;
		openAicentos(): void;
	};
}

function downloadTextFile(fileName: string, text: string): void {
	const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
	const anchor = document.createElement("a");
	anchor.href = url;
	anchor.download = fileName;
	anchor.click();
	URL.revokeObjectURL(url);
}

/**
 * 内容创作连接层：项目存 localStorage（与侧栏布局等渲染层偏好同一模式），
 * 导出文本由纯逻辑现算；逐镜生成把提示词预填新会话草稿后跳转——
 * video-gen 只在会话里提供 generate_video 工具，渲染层无直调接口。
 */
export function useContentStudioModel(): ContentStudioModel {
	const { t } = useTranslation("content-studio");
	const navigate = useNavigate();
	const conversationCwd = useAtomValue(defaultConversationCwdAtom);
	const [projects, setProjects] = useState<StudioProject[]>(() => loadStudioProjects(localStorage));
	const [selectedId, setSelectedId] = useState<string | null>(() => projects[0]?.id ?? null);
	const [copiedKey, setCopiedKey] = useState<string | null>(null);

	const selected = useMemo(
		() => projects.find((project) => project.id === selectedId) ?? projects[0] ?? null,
		[projects, selectedId],
	);

	const commit = useCallback((next: StudioProject[]) => {
		setProjects(next);
		saveStudioProjects(localStorage, next);
	}, []);

	const replaceSelected = useCallback(
		(transform: (project: StudioProject) => StudioProject) => {
			if (!selected) return;
			commit(projects.map((project) => (project.id === selected.id ? transform(project) : project)));
		},
		[commit, projects, selected],
	);

	const exportLabels = useMemo(
		() => ({
			promptsTitle: t("exportLabels.promptsTitle"),
			duration: t("exportLabels.duration"),
			prompt: t("exportLabels.prompt"),
			dialogue: t("exportLabels.dialogue"),
			clip: t("exportLabels.clip"),
		}),
		[t],
	);

	const actions = useMemo<ContentStudioModel["actions"]>(
		() => ({
			createProject() {
				const project = createProject(t("projects.untitled"));
				commit([project, ...projects]);
				setSelectedId(project.id);
			},
			selectProject(id) {
				setSelectedId(id);
			},
			deleteProject(id) {
				const next = projects.filter((project) => project.id !== id);
				commit(next);
				if (selectedId === id) setSelectedId(next[0]?.id ?? null);
			},
			updateSelected(patch) {
				replaceSelected((project) => updateProject(project, patch));
			},
			addShot() {
				replaceSelected((project) => addShot(project));
			},
			updateShot(shotId, patch) {
				replaceSelected((project) => updateShot(project, shotId, patch));
			},
			removeShot(shotId) {
				replaceSelected((project) => removeShot(project, shotId));
			},
			moveShot(shotId, direction) {
				replaceSelected((project) => moveShot(project, shotId, direction));
			},
			copyText(key, text) {
				void navigator.clipboard
					.writeText(text)
					.then(() => {
						setCopiedKey(key);
						window.setTimeout(() => setCopiedKey((current) => (current === key ? null : current)), 1600);
					})
					.catch(() => {
						// 剪贴板不可用时静默：导出按钮仍可下载同一份文本。
					});
			},
			downloadText(fileName, text) {
				downloadTextFile(fileName, text);
			},
			generateShotVideo(shot, index) {
				if (!selected) return;
				const draft = buildShotVideoPrompt(selected, shot, index, {
					instruction: t("video.draftInstruction"),
					scene: t("video.draftScene"),
					duration: t("video.draftDuration"),
					dialogue: t("video.draftDialogue"),
					modelHint: t("video.draftModelHint"),
				});
				// 草稿必须先于跳转写入（同插件 navigation.open 的约定）。
				if (conversationCwd) {
					prefillNewSessionInputDraft(conversationCwd, draft);
					void navigate(newSessionTarget(conversationCwd));
				} else {
					// 默认会话目录还没就绪：退化为复制提示词，不丢内容。
					actions.copyText(`shot-${shot.id}`, draft);
				}
			},
			openAgentSettings() {
				void navigate({ to: "/settings/$tab", params: { tab: "context" } });
			},
			openAicentos() {
				void navigate({ to: "/aicentos" });
			},
		}),
		[commit, conversationCwd, navigate, projects, replaceSelected, selected, selectedId, t],
	);

	return {
		projects,
		selected,
		srt: selected ? buildSrt(selected) : "",
		promptsMarkdown: selected ? buildPromptsMarkdown(selected, exportLabels) : "",
		buildScript: selected ? buildFfmpegScript(selected) : "",
		totalDuration: selected ? totalDurationSec(selected) : 0,
		copiedKey,
		actions,
	};
}
