import { useBatchTasks } from "@domains/batch-tasks/hooks/useBatchTasks";
import { newSessionTarget } from "@shared/app-shell/new-session-route";
import { i18n } from "@shared/i18n";
import { pathBasename } from "@shared/lib/utils";
import type { Project, SessionInfo } from "@shared/store/atoms";
import {
	activeSessionAtom,
	archivedSessionPathsAtom,
	batchProjectsAtom,
	confirmDialogAtom,
	conversationFilterTagId,
	conversationTagsAtom,
	defaultConversationCwdAtom,
	defaultConversationFilterAtom,
	defaultImConversationCwdAtom,
	expandedBatchProjectsAtom,
	pendingSessionOpenAtom,
} from "@shared/store/atoms";
import { forgetRemovedSessionReferences } from "@shared/store/session-reference-cleanup";
import {
	type SidebarSectionId,
	sidebarHiddenProjectsAtom,
	sidebarSectionLayoutAtom,
	sidebarStatusSectionLayoutAtom,
} from "@shared/store/sidebar-sections";
import { sidebarSessionGroupingAtom } from "@shared/store/sidebar-session-view-atoms";
import { MAIN_SPACE, spacesAtom } from "@shared/store/spaces";
import { revealNewSessionTab, revealSessionTab } from "@shared/store/standalone-activity-atoms";
import { showToast } from "@shared/store/toast-atoms";
import { assignmentKey, groupOf, workspaceStateAtom } from "@shared/workspace/workspace-atoms";
import { useMatches, useNavigate } from "@tanstack/react-router";
import { useAtom, useAtomValue, useSetAtom, useStore } from "jotai";
import { selectAtom } from "jotai/utils";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { conversationTagIds } from "../../../../../../../shared/conversation-tags";
import { resolveProjectGoneCleanup } from "../../../../hooks/project-gone-cleanup";
import { resolveSessionOpenTarget } from "../../../../hooks/session-open-target";
import { useProjects } from "../../../../hooks/useProjects";
import { rememberSpaceLocation } from "../../../../hooks/useSpaceNavigation";
import {
	projectSidebarConversations,
	type SidebarConversationInfo,
	sessionsInSelectedSpace,
} from "../../../../services/sidebar-conversation-projection";
import { flattenSidebarConversations } from "../../../../services/sidebar-flat-conversations";
import { resolveSidebarSelectionState } from "./sidebar-selection-state";
import type { ArchivedSidebarSessionEntry, BatchProjectEntry, ProjectsPanelModel, ProjectsPanelProps } from "./types";
import { useSidebarSelectionIntent } from "./useSidebarSelectionIntent";

const EMPTY_SESSIONS: SessionInfo[] = [];
const EMPTY_BATCH_PROJECTS: BatchProjectEntry[] = [];
const EMPTY_CONVERSATIONS: SidebarConversationInfo[] = [];

/**
 * 侧栏只关心当前会话的 path / cwd。订阅 activeSession 整个对象会让 session 上任何字段
 * 变动（token 计数、运行状态）都把整块项目面板重渲染一遍。
 */
const activeSessionPathAtom = selectAtom(activeSessionAtom, (session) => session?.sessionPath ?? "");
const activeSessionCwdAtom = selectAtom(activeSessionAtom, (session) => session?.cwd ?? "");
const pendingSessionPathAtom = selectAtom(pendingSessionOpenAtom, (session) => session?.sessionPath ?? "");

export function useProjectsPanelModel({
	filter,
	onOpenSession,
}: Pick<ProjectsPanelProps, "filter" | "onOpenSession">): ProjectsPanelModel {
	const { t } = useTranslation("project");
	const {
		projects,
		projectsInitialized,
		sessionsMap,
		sessionLoadingCwds,
		expandedProjects,
		expandProject,
		collapseProject,
		deleteSession,
		renameSession,
		archiveProject,
		removeProject,
		loadSessions,
		removeArchivedSessions,
		removePinnedSessions,
	} = useProjects();
	const archivedSessionPaths = useAtomValue(archivedSessionPathsAtom);
	const activeSessionPathValue = useAtomValue(activeSessionPathAtom);
	const pendingSessionPath = useAtomValue(pendingSessionPathAtom);
	const activeSessionCwd = useAtomValue(activeSessionCwdAtom);
	const store = useStore();
	const imCwd = useAtomValue(defaultImConversationCwdAtom);
	const setActiveSession = useSetAtom(activeSessionAtom);
	const setConfirm = useSetAtom(confirmDialogAtom);
	const navigate = useNavigate();
	const matches = useMatches();
	const currentPath = matches[matches.length - 1]?.pathname ?? "/";
	const routeParams = matches[matches.length - 1]?.params as { path?: string; cwd?: string } | undefined;
	const viewerSessionPath = routeParams?.path ? decodeURIComponent(routeParams.path) : "";
	/** `/project/$cwd` 与 `/new-session/$cwd` 的参数值本身是编码过的（见导航处的 encodeURIComponent）。 */
	const routeCwd = routeParams?.cwd ? decodeURIComponent(routeParams.cwd) : "";
	const { fallbackSelection, settledSelection } = resolveSidebarSelectionState({
		currentPath,
		activeSessionPath: activeSessionPathValue,
		pendingSessionPath,
		viewerSessionPath,
	});
	const { selectionIntent: sidebarSelectionIntent, selectAfterPaint } = useSidebarSelectionIntent(settledSelection);
	const selectedSession = sidebarSelectionIntent ?? fallbackSelection;
	const activeSessionPath = selectedSession?.path ?? "";
	const batchProjects = useAtomValue(batchProjectsAtom);
	const [expandedBatchProjects, setExpandedBatchProjects] = useAtom(expandedBatchProjectsAtom);
	const { deleteTask: deleteBatchTask, deleteProject: deleteBatchProject } = useBatchTasks();
	const defaultConversationFilter = useAtomValue(defaultConversationFilterAtom);
	const spacesState = useAtomValue(spacesAtom);
	const tagFilterId = conversationFilterTagId(defaultConversationFilter);
	const tags = useAtomValue(conversationTagsAtom);
	const sessionGrouping = useAtomValue(sidebarSessionGroupingAtom);
	const projectSectionLayout = useAtomValue(sidebarSectionLayoutAtom);
	const statusSectionLayout = useAtomValue(sidebarStatusSectionLayoutAtom);
	const hiddenProjects = useAtomValue(sidebarHiddenProjectsAtom);
	const conversationsShown = !projectSectionLayout.hidden.includes("conversations");
	const sectionLayout = sessionGrouping === "status" ? statusSectionLayout : projectSectionLayout;
	// Claw 会话不归属任何自建工作空间，只在主工作空间显示。
	const visibleSections = useMemo<SidebarSectionId[]>(() => {
		const sections = sectionLayout.order.filter(
			(id) =>
				!sectionLayout.hidden.includes(id) &&
				(id !== "claw" || (spacesState.selected === MAIN_SPACE && imCwd !== "")),
		);
		// 按状态分组时项目和对话合成的列表固定在最上面，占「对话」这一段。
		return sessionGrouping === "status" ? ["conversations", ...sections] : sections;
	}, [imCwd, sectionLayout, sessionGrouping, spacesState.selected]);
	const clawVisible = visibleSections.includes("claw");
	const clawProject = useMemo<Project | undefined>(
		() => (clawVisible ? { cwd: imCwd, name: "Claw", type: "normal", isDefault: true, sessionCount: 0 } : undefined),
		[clawVisible, imCwd],
	);
	const defaultConversationCwd = useAtomValue(defaultConversationCwdAtom);

	const expandBatchProject = useCallback(
		(cwd: string) => {
			setExpandedBatchProjects((prev) => {
				if (prev.has(cwd)) return prev;
				const next = new Set(prev);
				next.add(cwd);
				return next;
			});
		},
		[setExpandedBatchProjects],
	);

	const collapseBatchProject = useCallback(
		(cwd: string) => {
			setExpandedBatchProjects((prev) => {
				if (!prev.has(cwd)) return prev;
				const next = new Set(prev);
				next.delete(cwd);
				return next;
			});
		},
		[setExpandedBatchProjects],
	);

	const visibleBatchProjects = useMemo(
		() => batchProjects.filter((project) => project.tasks.some((task) => task.sessionPath)),
		[batchProjects],
	);

	const batchAsProjects = useMemo<BatchProjectEntry[]>(
		() =>
			visibleBatchProjects.map((batchProject) => {
				const tasksWithSession = batchProject.tasks.filter((task) => task.sessionPath);
				return {
					project: {
						cwd: batchProject.id,
						name: batchProject.name,
						sessionCount: tasksWithSession.length,
						type: "batch",
					},
					sessions: tasksWithSession.map((task) => ({
						kind: "conversation" as const,
						id: task.id,
						path: task.sessionPath!,
						cwd: task.cwd,
						name: task.name || undefined,
						firstMessage: task.name || task.id,
						modifiedAt: task.updatedAt,
					})),
				};
			}),
		[visibleBatchProjects],
	);

	const showBatchGroup = filter === "all" || filter === "batch";
	const defaultProject = useMemo(() => projects.find((project) => project.isDefault), [projects]);
	const defaultSessionsCwd = defaultProject?.cwd;
	// 工作空间过滤：只显示属于当前分组的项目（未归属的落在主分组）。
	const workspaceState = useAtomValue(workspaceStateAtom);

	const filteredProjects = useMemo(() => {
		const visible = projects
			.filter((project) => project.type !== "batch" && !project.isDefault)
			// 只显示属于当前分组的项目；未归属的落在主分组。
			.filter(
				(project) => groupOf(workspaceState, assignmentKey("project", project.cwd)) === workspaceState.activeId,
			);
		if (filter === "all") return visible;
		return visible.filter((project) => project.type === filter);
	}, [projects, filter, workspaceState]);
	// 「过滤」只影响列表里显示什么；空状态等判断仍看工作空间里实际有没有项目。
	const shownUserProjects = useMemo(
		() =>
			hiddenProjects.size === 0 ? filteredProjects : filteredProjects.filter(({ cwd }) => !hiddenProjects.has(cwd)),
		[filteredProjects, hiddenProjects],
	);

	const navigateProject = useCallback(
		(cwd: string) => {
			void (async () => {
				// 内嵌预览由文件 tab 的挂载/卸载按 cwd 记忆与恢复，这里不主动清空，
				// 否则切回原项目时预览会丢失（见 file-preview-atoms 的 remember/restore）。
				await navigate({ to: "/project/$cwd", params: { cwd: encodeURIComponent(cwd) } });
				setActiveSession(null);
			})();
		},
		[navigate, setActiveSession],
	);

	const newSession = useCallback(
		(cwd: string) => {
			revealNewSessionTab(cwd);
			void navigate(newSessionTarget(cwd));
		},
		[navigate],
	);

	/**
	 * 标签档下新建的会话会继承当前标签（见 applyActiveTagFilterToNewConversation），
	 * 所以档位保持不动：切回「对话」反而会把用户从自己选的标签视图里踢出去。
	 */
	const defaultNewSession = newSession;

	// sessionsMap 每次 listSessions 回填都会换 Map 引用。openSessionByTarget 作为
	// onSelectSession 传进每个 memo 的 ProjectGroup，若直接依赖 sessionsMap，任意一次
	// 回填都会击穿所有项目组的 memo。事件回调只在点击时才需要最新值，走 ref 读取。
	const sessionsMapRef = useRef(sessionsMap);
	useEffect(() => {
		sessionsMapRef.current = sessionsMap;
	}, [sessionsMap]);
	const openInteractiveSession = useCallback(
		async (cwd: string, path: string, executionMode?: Parameters<ProjectsPanelProps["onOpenSession"]>[2]) => {
			const previousPath = store.get(activeSessionAtom)?.sessionPath;
			// 从侧栏打开会话先回到它的对话标签；已打开的面板标签和独立模式布局照旧保留。
			revealSessionTab(path, store);
			if (executionMode === undefined) await onOpenSession(cwd, path);
			else await onOpenSession(cwd, path, executionMode);
			const activePath = store.get(activeSessionAtom)?.sessionPath;
			if (!activePath) return false;
			return activePath === previousPath ? undefined : ({ kind: "conversation", path: activePath } as const);
		},
		[onOpenSession, store],
	);

	const openSessionByTarget = useCallback(
		(cwd: string, path: string) => {
			const target = resolveSessionOpenTarget(sessionsMapRef.current.get(cwd), path);
			if (target === "unavailable") {
				// 文件头读不出来的残档既不能交互式恢复也不能进只读视图。以前这里直接 return，
				// 用户点下去毫无反应，只能反复点。说清楚它坏了、而且可以删。
				showToast({ variant: "warning", message: i18n.t("chat:session.unavailableNotice") });
				return;
			}
			if (target === "viewer") {
				selectAfterPaint({ kind: "conversation", path }, () =>
					(async () => {
						// 记住这个空间上次停在哪个只读会话，切走再回来才不会落到另一个会话上。
						rememberSpaceLocation(store, { kind: "conversation", cwd, path, viewer: true });
						await navigate({ to: "/viewer/$path", params: { path: encodeURIComponent(path) } });
					})(),
				);
				return;
			}
			selectAfterPaint({ kind: "conversation", path }, () => openInteractiveSession(cwd, path));
		},
		[navigate, openInteractiveSession, selectAfterPaint, store],
	);

	const selectSidebarSession = useCallback(
		(cwd: string, session: SidebarConversationInfo) => openSessionByTarget(cwd, session.path),
		[openSessionByTarget],
	);

	const selectBatchSession = useCallback(
		(_cwd: string, session: SidebarConversationInfo) => {
			const task = visibleBatchProjects
				.flatMap((project) => project.tasks)
				.find((item) => item.sessionPath === session.path);
			if (!task) return;
			selectAfterPaint({ kind: "conversation", path: session.path }, () =>
				openInteractiveSession(task.cwd, session.path, task.executionMode),
			);
		},
		[openInteractiveSession, selectAfterPaint, visibleBatchProjects],
	);

	// 对话、Claw 与项目区共用同一套判定；cwd 由各分段逐层传下，
	// 保证查 access 用的是会话真正所属的 cwd。
	const defaultSelectSession = selectSidebarSession;

	const deletePanelSession = useCallback(
		(session: SidebarConversationInfo) => {
			const wasActive = activeSessionPathValue === session.path;
			const goToProjectDetail = (projectCwd: string): void => {
				if (!wasActive) return;
				setActiveSession(null);
				if (currentPath === "/") {
					void navigate(newSessionTarget(projectCwd));
				}
			};
			const batchMatch = batchProjects.find((project) =>
				project.tasks.some((task) => task.sessionPath === session.path),
			);
			if (batchMatch) {
				const task = batchMatch.tasks.find((item) => item.sessionPath === session.path);
				if (task) {
					void deleteBatchTask(batchMatch.id, task.id);
					goToProjectDetail(batchMatch.id);
					return;
				}
			}
			void deleteSession(session.cwd, session.path).catch((error: unknown) => {
				showToast({
					variant: "error",
					message: i18n.t("project:sidebar.dialogs.deleteSessionFailed", {
						reason: error instanceof Error ? error.message : String(error),
					}),
				});
				void loadSessions(session.cwd).catch(() => undefined);
			});
			goToProjectDetail(session.cwd);
		},
		[
			activeSessionPathValue,
			activeTeamSessionId,
			batchProjects,
			deleteBatchTask,
			deleteSession,
			setActiveSession,
			currentPath,
			navigate,
			loadSessions,
		],
	);

	const renamePanelSession = useCallback(
		(cwd: string, sessionPath: string, name: string) => {
			void renameSession(cwd, sessionPath, name);
		},
		[renameSession],
	);

	const cleanupAfterProjectGone = useCallback(
		(projectCwd: string, sessionPathsInProject: string[]) => {
			const { clearActiveSession, navigation } = resolveProjectGoneCleanup(projectCwd, sessionPathsInProject, {
				currentPath,
				routeCwd,
				routeSessionPath: viewerSessionPath,
				activeSessionCwd,
				activeSessionPath: activeSessionPathValue,
				defaultConversationCwd,
			});
			if (clearActiveSession) setActiveSession(null);
			if (navigation.kind === "new-session") {
				void navigate(newSessionTarget(navigation.cwd));
				return;
			}
			if (navigation.kind === "home") void navigate({ to: "/" });
		},
		[
			activeSessionCwd,
			activeSessionPathValue,
			setActiveSession,
			currentPath,
			routeCwd,
			viewerSessionPath,
			defaultConversationCwd,
			navigate,
		],
	);

	const confirmDeleteBatchProject = useCallback(
		(batch: (typeof batchProjects)[number]) => {
			const taskPaths = batch.tasks.map((task) => task.sessionPath).filter((path): path is string => Boolean(path));
			setConfirm({
				title: t("sidebar.dialogs.deleteBatchTitle"),
				message: t("sidebar.dialogs.deleteBatchMessage", { name: batch.name }),
				confirmLabel: t("sidebar.dialogs.deleteConfirm"),
				variant: "danger",
				onConfirm: async () => {
					await deleteBatchProject(batch.id);
					cleanupAfterProjectGone(batch.id, taskPaths);
				},
			});
		},
		[cleanupAfterProjectGone, deleteBatchProject, setConfirm, t],
	);

	const removePanelProject = useCallback(
		(cwd: string) => {
			const batch = batchProjects.find((project) => project.id === cwd);
			if (batch) {
				confirmDeleteBatchProject(batch);
				return;
			}
			const project = projects.find((item) => item.cwd === cwd);
			const displayName = project?.name ?? pathBasename(cwd);
			const sessionPaths = (sessionsMap.get(cwd) ?? []).map((session) => session.path);
			setConfirm({
				title: t("sidebar.dialogs.removeTitle"),
				message: t("sidebar.dialogs.removeMessage", { name: displayName }),
				confirmLabel: t("sidebar.dialogs.removeConfirm"),
				variant: "default",
				onConfirm: async () => {
					await removeProject(cwd);
					cleanupAfterProjectGone(cwd, sessionPaths);
				},
			});
		},
		[
			batchProjects,
			confirmDeleteBatchProject,
			projects,
			sessionsMap,
			setConfirm,
			t,
			removeProject,
			cleanupAfterProjectGone,
		],
	);

	const clearConversation = useCallback(
		(cwd: string) => {
			// 默认对话目录由所有工作空间共用：不算清当前空间的会话，就会把别的空间的会话一起删掉。
			// 先过侧栏投影：它才是「一个会话行算哪种会话」的唯一来源，这里不再另写一套键规则。
			const allSessions = sessionsInSelectedSpace(
				projectSidebarConversations(sessionsMap.get(cwd) ?? EMPTY_SESSIONS),
				spacesState,
			);
			setConfirm({
				title: t("sidebar.dialogs.clearConversationTitle"),
				message: t("sidebar.dialogs.clearConversationMessage", { count: allSessions.length }),
				confirmLabel: t("sidebar.dialogs.clearConfirm"),
				variant: "danger",
				onConfirm: async () => {
					const current = store.get(spacesAtom);
					const paths = sessionsInSelectedSpace(allSessions, current);
					// 运行中的会话正在往自己的历史里追加，先删文件只会让 runtime 继续往已删除的路径写。
					const running = new Set(await window.centfox.session.listRunning());
					if (paths.some((session) => running.has(session.path))) return;
					if (current.selected === MAIN_SPACE && Object.keys(current.conversations).length === 0) {
						await window.centfox.session.clearDefaultConversation("conversation");
					} else {
						for (const session of paths) await window.centfox.session.delete(session.path);
					}
					const removedPaths = new Set(paths.map((session) => session.path));
					forgetRemovedSessionReferences(store, removedPaths);
					removePinnedSessions(removedPaths);
					removeArchivedSessions?.(removedPaths);
					if (
						removedPaths.has(activeSessionPathValue) ||
						(spacesState.selected === MAIN_SPACE && activeSessionCwd === cwd && !removedPaths.size)
					) {
						setActiveSession(null);
						void navigate(newSessionTarget(cwd));
					}
					await loadSessions(cwd);
				},
			});
		},
		[
			store,
			setConfirm,
			sessionsMap,
			spacesState,
			activeSessionPathValue,
			activeSessionCwd,
			setActiveSession,
			navigate,
			loadSessions,
			removeArchivedSessions,
			removePinnedSessions,
			t,
		],
	);

	const clearClaw = useCallback(() => {
		const imSessions = sessionsMap.get(imCwd) ?? [];
		setConfirm({
			title: t("sidebar.dialogs.clearClawTitle"),
			message: t("sidebar.dialogs.clearClawMessage", { count: imSessions.length }),
			confirmLabel: t("sidebar.dialogs.clearConfirm"),
			variant: "danger",
			onConfirm: async () => {
				await window.centfox.session.clearDefaultConversation("claw");
				const removedPaths = new Set(imSessions.map((session) => session.path));
				forgetRemovedSessionReferences(store, removedPaths);
				removePinnedSessions(removedPaths);
				removeArchivedSessions?.(removedPaths);
				if (removedPaths.has(activeSessionPathValue)) {
					setActiveSession(null);
					void navigate({
						to: "/new-session/$cwd",
						params: { cwd: encodeURIComponent(defaultConversationCwd) },
					});
				}
				if (imCwd) await loadSessions(imCwd);
			},
		});
	}, [
		setConfirm,
		sessionsMap,
		imCwd,
		defaultConversationCwd,
		activeSessionPathValue,
		setActiveSession,
		navigate,
		loadSessions,
		removeArchivedSessions,
		removePinnedSessions,
		store,
		t,
	]);

	const activeProjectCandidates = useMemo(() => {
		if (!currentPath.startsWith("/project/")) return new Set<string>();
		const raw = currentPath.slice("/project/".length);
		if (!raw) return new Set<string>();
		const variants = new Set<string>([raw]);
		let value = raw;
		for (let i = 0; i < 3; i++) {
			try {
				const decoded = decodeURIComponent(value);
				if (decoded === value) break;
				variants.add(decoded);
				value = decoded;
			} catch {
				break;
			}
		}
		return variants;
	}, [currentPath]);

	const isProjectActive = useCallback((cwd: string) => activeProjectCandidates.has(cwd), [activeProjectCandidates]);

	// 批量任务不属于任何空间；切到非主空间时整组隐藏（与项目区、对话区一致）。
	const spaceScopedBatchProjects = useMemo(
		() => (spacesState.selected === MAIN_SPACE ? batchAsProjects : EMPTY_BATCH_PROJECTS),
		[batchAsProjects, spacesState.selected],
	);

	const noOtherProjects = filteredProjects.length === 0 && (!showBatchGroup || spaceScopedBatchProjects.length === 0);

	useEffect(() => {
		if (clawVisible) void loadSessions(imCwd);
	}, [clawVisible, imCwd, loadSessions]);

	const ordinaryDefaultSessions = defaultSessionsCwd
		? (sessionsMap.get(defaultSessionsCwd) ?? EMPTY_SESSIONS)
		: EMPTY_SESSIONS;
	const allDefaultSessions = useMemo(
		() => sessionsInSelectedSpace(projectSidebarConversations(ordinaryDefaultSessions), spacesState),
		[ordinaryDefaultSessions, spacesState],
	);
	const defaultSessions = useMemo(
		() =>
			archivedSessionPaths.size === 0
				? allDefaultSessions
				: allDefaultSessions.filter((session) => !archivedSessionPaths.has(session.path)),
		[allDefaultSessions, archivedSessionPaths],
	);
	const allClawSessions = useMemo(
		() => (clawVisible ? projectSidebarConversations(sessionsMap.get(imCwd) ?? EMPTY_SESSIONS) : []),
		[clawVisible, imCwd, sessionsMap],
	);
	const clawSessions = useMemo(
		() => allClawSessions.filter((session) => !archivedSessionPaths.has(session.path)),
		[allClawSessions, archivedSessionPaths],
	);
	const allProjectSidebarSessions = useMemo(() => {
		const result = new Map<string, SidebarConversationInfo[]>();
		for (const project of filteredProjects) {
			result.set(project.cwd, projectSidebarConversations(sessionsMap.get(project.cwd) ?? EMPTY_SESSIONS));
		}
		return result;
	}, [sessionsMap, filteredProjects]);
	const projectSidebarSessions = useMemo(() => {
		if (archivedSessionPaths.size === 0) return allProjectSidebarSessions;
		const result = new Map<string, SidebarConversationInfo[]>();
		for (const [cwd, sessions] of allProjectSidebarSessions) {
			result.set(
				cwd,
				sessions.filter((session) => !archivedSessionPaths.has(session.path)),
			);
		}
		return result;
	}, [allProjectSidebarSessions, archivedSessionPaths]);
	const archivedSessions = useMemo<ArchivedSidebarSessionEntry[]>(() => {
		if (archivedSessionPaths.size === 0) return [];
		const entries: ArchivedSidebarSessionEntry[] = [];
		const seen = new Set<string>();
		const defaultCwdValue = defaultSessionsCwd ?? "";
		for (const { sessions, cwd, allowMutations } of [
			// 按项目分组时「已归档」是独立的一段，不随「对话列表」一起隐藏。
			{
				sessions: conversationsShown || sessionGrouping === "project" ? allDefaultSessions : EMPTY_CONVERSATIONS,
				cwd: defaultCwdValue,
				allowMutations: true,
			},
			{ sessions: allClawSessions, cwd: imCwd, allowMutations: false },
		]) {
			for (const session of sessions) {
				const archivedAt = archivedSessionPaths.get(session.path)?.archivedAt;
				if (archivedAt === undefined || seen.has(session.path)) continue;
				seen.add(session.path);
				entries.push({ archivedAt, allowMutations, cwd, session });
			}
		}
		for (const project of shownUserProjects) {
			const projectLabel = project.name ?? pathBasename(project.cwd);
			for (const session of allProjectSidebarSessions.get(project.cwd) ?? []) {
				const archivedAt = archivedSessionPaths.get(session.path)?.archivedAt;
				if (archivedAt === undefined || seen.has(session.path)) continue;
				seen.add(session.path);
				entries.push({
					archivedAt,
					allowMutations: true,
					cwd: project.cwd,
					projectLabel,
					session,
				});
			}
		}
		entries.sort((a, b) => b.archivedAt - a.archivedAt);
		return entries;
	}, [
		allClawSessions,
		allDefaultSessions,
		allProjectSidebarSessions,
		archivedSessionPaths,
		conversationsShown,
		defaultSessionsCwd,
		imCwd,
		sessionGrouping,
		shownUserProjects,
	]);
	// 存在已归档会话但尚未在已加载列表中找到时，首帧绘制后补读未展开的项目，避免重启后丢失已归档入口。
	const requestedArchivedCwdsRef = useRef(new Set<string>());
	useEffect(() => {
		if (archivedSessionPaths.size === 0) {
			requestedArchivedCwdsRef.current.clear();
			return;
		}
		const loadedPaths = new Set<string>();
		for (const sessions of sessionsMap.values()) {
			for (const session of sessions) loadedPaths.add(session.path);
		}
		let hasUnresolved = false;
		for (const path of archivedSessionPaths.keys()) {
			if (!loadedPaths.has(path)) {
				hasUnresolved = true;
				break;
			}
		}
		if (!hasUnresolved) return;
		for (const { cwd } of filteredProjects) {
			if (sessionsMap.has(cwd) || requestedArchivedCwdsRef.current.has(cwd)) continue;
			requestedArchivedCwdsRef.current.add(cwd);
			void loadSessions(cwd);
		}
	}, [archivedSessionPaths, loadSessions, sessionsMap, filteredProjects]);
	const matchesTag = useCallback(
		(session: SidebarConversationInfo) =>
			tagFilterId === null || conversationTagIds(tags, session.path).includes(tagFilterId),
		[tagFilterId, tags],
	);
	// 筛选中只留有匹配会话的项目；没有筛选时直接沿用原数组，不打断各项目组的 memo。
	const filterGroups = useCallback(
		(groups: BatchProjectEntry[]): BatchProjectEntry[] =>
			tagFilterId === null
				? groups
				: groups
						.map(({ project, sessions }) => ({ project, sessions: sessions.filter(matchesTag) }))
						.filter(({ sessions }) => sessions.length > 0),
		[matchesTag, tagFilterId],
	);
	const batchGroups = useMemo(
		() =>
			filterGroups(spaceScopedBatchProjects.filter(({ project }) => !hiddenProjects.has(project.id ?? project.cwd))),
		[filterGroups, hiddenProjects, spaceScopedBatchProjects],
	);
	const projectGroups = useMemo(
		() =>
			filterGroups(
				shownUserProjects.map((project) => ({
					project,
					sessions: projectSidebarSessions.get(project.cwd) ?? EMPTY_CONVERSATIONS,
				})),
			),
		[filterGroups, projectSidebarSessions, shownUserProjects],
	);
	// 筛选中默认全部展开，否则只看到项目名、看不到结果；此间的折叠是临时的，不改用户原来的展开状态。
	const [collapsedInFilter, setCollapsedInFilter] = useState<ReadonlySet<string>>(() => new Set<string>());
	const [prevTagFilterId, setPrevTagFilterId] = useState(tagFilterId);
	if (prevTagFilterId !== tagFilterId) {
		setPrevTagFilterId(tagFilterId);
		setCollapsedInFilter(new Set());
	}
	const setExpandedInFilter = useCallback((cwd: string, expanded: boolean) => {
		setCollapsedInFilter((prev) => {
			const next = new Set(prev);
			if (expanded) next.delete(cwd);
			else next.add(cwd);
			return next;
		});
	}, []);
	const expandInFilter = useCallback((cwd: string) => setExpandedInFilter(cwd, true), [setExpandedInFilter]);
	const collapseInFilter = useCallback((cwd: string) => setExpandedInFilter(cwd, false), [setExpandedInFilter]);
	const filtering = tagFilterId !== null;
	const grouping = sessionGrouping;
	const flatEnabled = grouping === "status";
	const flatDefaultSessions = conversationsShown ? defaultSessions.filter(matchesTag) : EMPTY_CONVERSATIONS;
	const flatProjects = shownUserProjects;
	useEffect(() => {
		if (!flatEnabled && tagFilterId === null) return;
		for (const project of flatProjects) {
			if (!sessionsMap.has(project.cwd)) void loadSessions(project.cwd);
		}
	}, [flatEnabled, flatProjects, sessionsMap, loadSessions, tagFilterId]);
	const flatConversations = useMemo(
		() =>
			flatEnabled
				? flattenSidebarConversations(
						flatDefaultSessions,
						flatProjects.map((project) => ({
							project,
							sessions:
								projectGroups.find((group) => group.project.cwd === project.cwd)?.sessions ??
								projectSidebarSessions.get(project.cwd) ??
								EMPTY_CONVERSATIONS,
						})),
					)
				: undefined,
		[flatEnabled, flatDefaultSessions, flatProjects, projectGroups, projectSidebarSessions],
	);
	const flatSessions = flatConversations?.sessions ?? defaultSessions.filter(matchesTag);
	const defaultProjectOrigins = flatConversations?.projectOrigins;
	const defaultSessionsLoaded = Boolean(defaultSessionsCwd && sessionsMap.has(defaultSessionsCwd));

	return {
		activeSessionPath,
		archivedSessions: filtering ? archivedSessions.filter(({ session }) => matchesTag(session)) : archivedSessions,
		batchGroups,
		batchProjects: spaceScopedBatchProjects,
		defaultConversationFilter,
		defaultProject,
		// 平铺时这里已经是合并后的列表；按项目分组时就是默认对话区自己的会话。
		defaultSessions: flatSessions,
		defaultProjectOrigins,
		clawProject,
		clawSessions,
		filteringByTag: filtering,
		defaultMatchCount: filtering ? defaultSessions.filter(matchesTag).length : defaultSessions.length,
		isProjectExpanded: (cwd) =>
			filtering ? !collapsedInFilter.has(cwd) : expandedProjects.has(cwd) || expandedBatchProjects.has(cwd),
		projectGroups,
		visibleSections,
		defaultSessionsLoading: Boolean(
			defaultSessionsCwd && sessionLoadingCwds.has(defaultSessionsCwd) && !defaultSessionsLoaded,
		),
		expandedBatchProjects,
		expandedProjects,
		filteredProjects,
		hasAnyUserProjects:
			projects.some((project) => !project.isDefault && project.type !== "batch") || batchProjects.length > 0,
		grouping,
		imCwd,
		noOtherProjects,
		projectSessions: (cwd) => projectSidebarSessions.get(cwd) ?? [],
		projectSessionsLoading: (cwd) => !sessionsMap.has(cwd) && sessionLoadingCwds.has(cwd),
		projectsLoading: !projectsInitialized,
		showBatchGroup,
		actions: {
			archiveProject: (cwd) => {
				void archiveProject(cwd);
			},
			batchNewSession: newSession,
			clearClaw,
			clearConversation,
			collapseBatchProject: filtering ? collapseInFilter : collapseBatchProject,
			collapseProject: filtering ? collapseInFilter : collapseProject,
			removeProject: removePanelProject,
			deleteSession: deletePanelSession,
			defaultNewSession,
			defaultSelectSession,
			expandBatchProject: filtering ? expandInFilter : expandBatchProject,
			expandProject: filtering ? expandInFilter : expandProject,
			isProjectActive,
			navigateProject,
			openClawSettings: () => {
				void navigate({ to: "/settings/$tab", params: { tab: "im" } });
			},
			renameSession: renamePanelSession,
			selectBatchSession,
			selectSession: selectSidebarSession,
			loadSessions: (cwd) => {
				void loadSessions(cwd);
			},
		},
	};
}
