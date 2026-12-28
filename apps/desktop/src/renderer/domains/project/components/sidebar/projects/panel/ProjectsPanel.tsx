import { ActiveTagChip } from "@centfox-org/theme-ui/project/ActiveTagChip";
import type { ProjectsPanelSection } from "@centfox-org/theme-ui/project/ProjectsPanelView";
import {
	SidebarProjectDisclosureContent,
	SidebarProjectDisclosureTrigger,
} from "@centfox-org/theme-ui/project/SidebarProjectDisclosure";
import { ProjectsLoadingView } from "@centfox-org/theme-ui/project/ProjectsLoadingView";
import { ProjectsPanelView } from "@centfox-org/theme-ui/project/ProjectsPanelView";
import { cn } from "@centfox-org/ui/utils";
import { sidebarProjectsOpenAtom } from "@shared/store/sidebar-disclosure-atoms";
import type { SidebarSectionId } from "@shared/store/sidebar-sections";
import { useAtom } from "jotai";
import { type ReactNode, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useConversationTagFilterModel } from "../../../../hooks/useConversationTagFilterModel";
import { AddProjectMenu } from "../../add-project/AddProjectMenu";
import { useConversationTagsSync } from "../../../../hooks/useConversationTagsSync";
import { ArchivedSessionsSection } from "./ArchivedSessionsSection";
import { ClawSection } from "./ClawSection";
import { DefaultConversationSection } from "./DefaultConversationSection";
import { ProjectGroupsSection } from "./ProjectGroupsSection";
import { ProjectsPanelEmptyState } from "./ProjectsPanelEmptyState";
import { ProjectsPanelMenus } from "./ProjectsPanelMenus";
import { useProjectsPanelModel } from "./useProjectsPanelModel";
import type { ProjectsPanelProps } from "./types";

export function ProjectsPanel(props: ProjectsPanelProps): JSX.Element {
	const { t } = useTranslation("project");
	const model = useProjectsPanelModel(props);
	const { activeTag } = useConversationTagFilterModel();
	const [projectsOpen, setProjectsOpen] = useAtom(sidebarProjectsOpenAtom);
	const projectsContentId = useId();
	useConversationTagsSync();
	const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null);

	const hasUserProjects =
		model.filteredProjects.length > 0 || (model.showBatchGroup && model.batchProjects.length > 0);
	const byProject = model.grouping === "project";
	const projectsVisible = model.visibleSections.includes("projects");
	// 按状态分组时两类会话合在一个列表里，任一类要显示就得有这个列表。
	const conversationsVisible =
		model.visibleSections.includes("conversations") || (!byProject && projectsVisible);
	const showEmpty = !hasUserProjects && !model.defaultProject;

	const defaultCwd = model.defaultProject?.cwd;
	const newConversation = (): void => {
		if (defaultCwd) model.actions.defaultNewSession(defaultCwd);
	};

	// 全新用户（没有任何项目、对话区也空着）才展示起步卡片。
	const showStartCard =
		conversationsVisible &&
		!hasUserProjects &&
		!model.defaultSessionsLoading &&
		model.defaultSessions.length === 0 &&
		model.defaultConversationFilter === "conversation";
	// 「添加项目」必须始终可达（openvetta/open-vetta#94）：引导卡片不在时，
	// 没有项目也要露出带「+」的项目区标题。
	const showAddProjectHeader = !showStartCard && !model.defaultSessionsLoading;
	// 按状态分组时项目会话已并入同一个列表，项目区整体收起；此时从顶部「新会话」页添加项目。
	const showProjectsRegion =
		projectsVisible &&
		byProject &&
		(model.filteringByTag
			? model.projectGroups.length > 0 || model.batchGroups.length > 0
			: hasUserProjects || showAddProjectHeader);
	const defaultSection =
		conversationsVisible && model.defaultProject && (!byProject || !model.filteringByTag || model.defaultMatchCount > 0) ? (
			<>
				<DefaultConversationSection
					groupByStatus={!byProject}
					count={model.defaultMatchCount}
					activeSessionPath={model.activeSessionPath}
					defaultConversationFilter={model.defaultConversationFilter}
					listClassName={props.defaultSessionListClassName}
					projectOrigins={model.defaultProjectOrigins}
					project={model.defaultProject}
					scrollParent={scrollEl}
					sessions={model.defaultSessions}
					sessionsLoading={model.defaultSessionsLoading}
					onNewSession={model.actions.defaultNewSession}
					onRenameSession={model.actions.renameSession}
					onSelectSession={model.actions.defaultSelectSession}
				/>
				{showStartCard && <ProjectsPanelEmptyState onNewConversation={newConversation} />}
			</>
		) : null;
	const archivedSection =
		model.archivedSessions.length > 0 ? (
			<ArchivedSessionsSection
				activeSessionPath={model.activeSessionPath}
				entries={model.archivedSessions}
				onSelectSession={model.actions.selectSession}
			/>
		) : null;
	const projectsSection = showProjectsRegion ? (
		<>
			<div className={cn("group relative z-20 flex items-center gap-1 pb-1 pr-1", props.projectsToolbarClassName)}>
				<SidebarProjectDisclosureTrigger
					contentId={projectsContentId}
					count={projectsOpen ? undefined : model.projectGroups.length + model.batchGroups.length}
					label={t("sidebar.projects.title")}
					open={projectsOpen}
					onOpenChange={setProjectsOpen}
				/>
				<div className="ml-auto flex shrink-0 items-center">
					<AddProjectMenu className="shrink-0" reveal={hasUserProjects ? "hover" : "always"} />
				</div>
			</div>
			<SidebarProjectDisclosureContent id={projectsContentId} open={projectsOpen}>
				<ProjectGroupsSection model={model} scrollParent={scrollEl} />
			</SidebarProjectDisclosureContent>
		</>
	) : null;
	// Claw 会话不能打标签，筛选时没有可显示的。
	const clawSection = model.clawProject && !model.filteringByTag ? (
		<ClawSection
			activeSessionPath={model.activeSessionPath}
			loading={model.projectSessionsLoading(model.clawProject.cwd)}
			project={model.clawProject}
			scrollParent={scrollEl}
			sessions={model.clawSessions}
			onRenameSession={model.actions.renameSession}
			onSelectSession={model.actions.defaultSelectSession}
		/>
	) : null;
	// 合并后的列表占「项目」「对话」里排在前面的那个位置。
	const mergedSlot = model.visibleSections.find((id) => id === "projects" || id === "conversations");
	const sectionContent: Record<SidebarSectionId, ReactNode> = {
		projects: byProject ? projectsSection : mergedSlot === "projects" ? defaultSection : null,
		conversations: byProject || mergedSlot === "conversations" ? defaultSection : null,
		claw: clawSection,
		archived: archivedSection,
	};
	const sections: ProjectsPanelSection[] = model.visibleSections
		.filter((id) => sectionContent[id] !== null)
		.map((id) => ({
			key: id,
			content: sectionContent[id],
			tourAnchor:
				sectionContent[id] === defaultSection
					? "sidebar-conversations"
					: id === "projects"
						? "sidebar-projects"
						: undefined,
		}));

	if (activeTag) {
		// 状态分组自带「没有匹配」的提示；按项目分组时各段都收起了，提示放在标签下面。
		const noMatch = byProject && sections.length === 0;
		sections.unshift({
			key: "tag-filter",
			content: (
				<div className="flex flex-col items-start px-1 pb-1 pt-0.5">
					<ActiveTagChip {...activeTag} />
					{noMatch ? (
						<p className="px-1.5 pt-2 text-[12px] text-muted-foreground">
							{t("sidebar.defaultConversation.emptyTagTitle")}
						</p>
					) : null}
				</div>
			),
		});
	}

	if (model.projectsLoading) return <ProjectsLoadingView />;

	return (
		<ProjectsPanelView
			emptyState={<ProjectsPanelEmptyState onNewConversation={newConversation} />}
			menus={<ProjectsPanelMenus model={model} />}
			onScrollRef={setScrollEl}
			scrollElement={scrollEl}
			quickScrollLabels={{
				bottom: t("sidebar.projects.scrollToBottom"),
				top: t("sidebar.projects.scrollToTop"),
			}}
			sections={sections}
			showEmpty={showEmpty}
		/>
	);
}
