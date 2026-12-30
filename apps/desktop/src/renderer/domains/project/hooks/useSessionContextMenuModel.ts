import { isSshProjectUri } from "@centfox/ssh-transport/project-uri";
import type { SessionContextMenuViewProps } from "@centfox-org/theme-ui/project";
import type { ContextMenuNode } from "@centfox-org/theme-ui/shared";
import { useSessionHandoff } from "@domains/conversation/components/worktree-handoff";
import { isSubPath } from "@shared/lib/utils";
import type { SessionInfo } from "@shared/store/atoms";
import {
	activeSessionAtom,
	archivedSessionPathsAtom,
	automationCreateRequestAtom,
	automationSessionLinksAtom,
	batchProjectsAtom,
	conversationBucketCwd,
	conversationTagEditorAtom,
	conversationTagsAtom,
	defaultConversationCwdAtom,
	defaultImConversationCwdAtom,
	inlineFilePreviewAtom,
import { showToast } from "@shared/store/toast-atoms";
import { useNavigate } from "@tanstack/react-router";
import { useAtomValue, useSetAtom } from "jotai";
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { conversationTagIds } from "../../../../shared/conversation-tags";
import { classifySession, formatSessionId } from "../services/session-id";

const isMac = navigator.platform.toUpperCase().includes("MAC");

export function useSessionContextMenuModel(
	session: SessionInfo,
	allowMutations: boolean,
	canTag: boolean,
	onClose: () => void,
	onDelete: (session: SessionInfo) => void,
): Omit<SessionContextMenuViewProps, "x" | "y"> {
	const { t } = useTranslation("project");
	const setRenamingSessionPath = useSetAtom(renamingSessionPathAtom);
	const archivedSessionPaths = useAtomValue(archivedSessionPathsAtom);
	const setSessionArchived = useSetAtom(setSessionArchivedAtom);
	const pinnedSessionPaths = useAtomValue(pinnedSessionPathsAtom);
	const setSessionPinned = useSetAtom(setSessionPinnedAtom);
	const tags = useAtomValue(conversationTagsAtom);
	const openTagEditor = useSetAtom(conversationTagEditorAtom);
	const requestAutomation = useSetAtom(automationCreateRequestAtom);
	const defaultCwd = useAtomValue(defaultConversationCwdAtom);
	const navigate = useNavigate();
	const sessionsMap = useAtomValue(sessionsMapAtom);
	const projects = useAtomValue(projectsAtom);
	const batchProjects = useAtomValue(batchProjectsAtom);
	const automationLinks = useAtomValue(automationSessionLinksAtom);
	const imCwd = useAtomValue(defaultImConversationCwdAtom);
	const handoff = useSessionHandoff();
	const setManageSessionsProject = useSetAtom(manageSessionsProjectAtom);
	const setActiveSession = useSetAtom(activeSessionAtom);
	const setInlineFilePreview = useSetAtom(inlineFilePreviewAtom);
	const grouping = useAtomValue(sidebarSessionGroupingAtom);
		const projectCwd = project.cwd;
		const target = { path: session.path, cwd: session.cwd };
		return session.cwd === projectCwd
			? {
					kind: "item",
					id: "handoff-worktree",
					label: t("contextMenu.moveToWorktree"),
					iconClassName: "icon-[mdi--source-branch-plus]",
					onSelect: () => {
						onClose();
						void handoff.toNewWorktree(target, projectCwd);
					},
				}
			: {
					kind: "item",
					id: "handoff-project",
					label: t("contextMenu.moveToProject"),
					iconClassName: "icon-[solar--folder-with-files-linear]",
					onSelect: () => {
						onClose();
						void handoff.toProject(target, projectCwd);
					},
				};
	}, [allowMutations, handoff, onClose, project, session, t]);

	const extraItems = useMemo<readonly ContextMenuNode[] | undefined>(() => {
		const items = [
			...(tagItems ?? []),
			...(automationItem ? [automationItem] : []),
			...(handoffItem ? [handoffItem] : []),
			...(projectDetailItem ? [projectDetailItem] : []),
			...(manageItem ? [manageItem] : []),
		];
		return items.length > 0 ? items : undefined;
	}, [automationItem, handoffItem, manageItem, projectDetailItem, tagItems]);

	return {
		archived,
		canDelete: allowMutations && session.access?.delete !== false,
		// 远程项目下的会话，工作目录在远端，系统文件管理器无从显示。
		canOpenInFolder: !isSshProjectUri(session.cwd),
		canRename: allowMutations && session.access?.rename !== false,
		extraItems,
		labels: {
			pin: pinned ? t("contextMenu.unpin") : t("contextMenu.pin"),
			rename: t("contextMenu.rename"),
			openInFolder: isMac ? t("contextMenu.openInFinder") : t("contextMenu.openInExplorer"),
			copySessionId: t(`contextMenu.copySessionId.${kind}`),
			archive: archived ? t("contextMenu.unarchive") : t("contextMenu.archive"),
			delete: t("contextMenu.delete"),
		},
		onClose,
		onCopySessionId: handleCopySessionId,
		onDelete: handleDelete,
		onOpenInFolder: handleOpenInFolder,
		onRename: handleRename,
		onToggleArchive: handleToggleArchive,
		onTogglePin: handleTogglePin,
	};
}
