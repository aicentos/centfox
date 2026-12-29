import type {
	DefaultConversationFilter,
	Project,
	SessionExecutionMode,
	SessionInfo,
	SidebarFilter,
} from "@shared/store/atoms";
import type { SidebarSectionId } from "@shared/store/sidebar-sections";
import type { SidebarSessionGrouping } from "@shared/store/sidebar-session-view-atoms";
import type { SidebarConversationInfo } from "../../../../services/sidebar-conversation-projection";
import type { SidebarConversationOrigin } from "../../../../services/sidebar-flat-conversations";

export interface ProjectsPanelProps {
	defaultSessionListClassName?: string;
	/** 宿主给项目区标题行追加的类名（主题自定义用）。 */
	projectsToolbarClassName?: string;
	filter: SidebarFilter;
	onOpenSession: (cwd: string, sessionPath?: string, executionMode?: SessionExecutionMode) => Promise<void>;
}
export interface BatchProjectEntry {
	project: Project;
	sessions: SidebarConversationInfo[];
}

export interface ArchivedSidebarSessionEntry {
	archivedAt: number;
	allowMutations: boolean;
	cwd: string;
	projectLabel?: string;
	session: SidebarConversationInfo;
}

export interface ProjectsPanelModel {
	activeSessionPath: string;
	archivedSessions: ArchivedSidebarSessionEntry[];
	batchProjects: BatchProjectEntry[];
	defaultConversationFilter: DefaultConversationFilter;
	defaultProject: Project | undefined;
	/**
	 * 平铺视图里每行会话真正所属的项目；键为 `sidebarConversationKey`。
	 * 不在表里的行属于默认「对话」区。按项目分组时为 undefined。
	 */
	defaultProjectOrigins: ReadonlyMap<string, SidebarConversationOrigin> | undefined;
	defaultSessions: SidebarConversationInfo[];
	/**
	 * Claw 分段对应的伪项目，cwd 是 im-gateway 自己的目录（ADR-0005），与「对话」是两个物理目录：
	 * 选中 / 查 access 必须用它，否则会错误地走交互式恢复而进不了只读视图。分段不显示时为空。
	 */
	clawProject: Project | undefined;
	clawSessions: SidebarConversationInfo[];
	/** 各分段按用户排好的顺序；按状态分组时「对话」是合并后的列表，恒在最前。已去掉隐藏的和当前工作空间没有的。 */
	visibleSections: readonly SidebarSectionId[];
	expandedBatchProjects: Set<string>;
	expandedProjects: Set<string>;
	filteredProjects: Project[];
	/** 任意工作空间里有没有用户项目；当前空间为空但别处有项目时不算全新用户。 */
	hasAnyUserProjects: boolean;
	/** 当前分组方式；平铺时项目区不渲染，默认对话区已含全部会话。 */
	grouping: SidebarSessionGrouping;
	imCwd: string;
	noOtherProjects: boolean /** 正按标签筛选：只显示有匹配会话的项目与分段。 */;
	filteringByTag: boolean;
	/** 「对话」里符合当前筛选的会话数；没有筛选时是全部。 */
	defaultMatchCount: number;
	isProjectExpanded: (cwd: string) => boolean;
	/** 列表里要显示的项目及其会话，已按「过滤」和标签筛选；`userProjects` / `projectSessions` 始终是全量。 */
	projectGroups: BatchProjectEntry[];
	batchGroups: BatchProjectEntry[];
	userProjects: Project[];
	projectSessions: (cwd: string) => SidebarConversationInfo[];
	projectSessionsLoading: (cwd: string) => boolean;
	projectsLoading: boolean;
	defaultSessionsLoading: boolean;
	showBatchGroup: boolean;
	actions: {
		archiveProject(cwd: string): void;
		batchNewSession(cwd: string): void;
		clearClaw(): void;
		clearConversation(cwd: string): void;
		collapseBatchProject(cwd: string): void;
		collapseProject(cwd: string): void;
		deleteSession(session: SessionInfo): void;
		defaultNewSession(cwd: string): void;
		defaultSelectSession(cwd: string, session: SidebarConversationInfo): void;
		expandBatchProject(cwd: string): void;
		expandProject(cwd: string): void;
		isProjectActive(cwd: string): boolean;
		/** 按需加载某个项目的会话：管理会话面板在项目未展开时直接打开也要看到内容。 */
		loadSessions(cwd: string): void;
		navigateProject(cwd: string): void;
		openClawSettings(): void;
		removeProject(cwd: string): void;
		renameSession(cwd: string, sessionPath: string, name: string): void;
		selectBatchSession(cwd: string, session: SidebarConversationInfo): void;
		selectSession(cwd: string, session: SidebarConversationInfo): void;
	};
}
