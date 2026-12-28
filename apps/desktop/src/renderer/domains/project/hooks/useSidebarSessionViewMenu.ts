import type { ContextMenuNode } from "@centfox-org/theme-ui/shared";
import { formatShortcut } from "@shared/lib/platform";
import {
	moveSection,
	type SidebarSectionId,
	setSectionVisible,
	sidebarSectionLayoutAtom,
	sidebarStatusSectionLayoutAtom,
} from "@shared/store/sidebar-sections";
import {
	DEFAULT_SIDEBAR_SESSION_SORT,
	sidebarSessionGroupingAtom,
	sidebarSessionSortAtom,
} from "@shared/store/sidebar-session-view-atoms";
import { useAtom } from "jotai";
import { useTranslation } from "react-i18next";
import { useConversationTagFilterModel } from "./useConversationTagFilterModel";
import { useSidebarProjectFilterModel } from "./useSidebarProjectFilterModel";

const SECTION_LABEL_KEYS = {
	projects: "sidebar.view.sectionProjects",
	conversations: "sidebar.view.sectionConversations",
	claw: "sidebar.view.sectionClaw",
	archived: "sidebar.view.sectionArchived",
} as const satisfies Record<SidebarSectionId, string>;

export interface SidebarSessionViewMenu {
	/** 列表正被项目、对话或标签过滤着，不是默认的全部显示。 */
	filtering: boolean;
	items: readonly ContextMenuNode[];
}

/** 侧栏会话的「过滤 / 标签 / 排序方式 / 展示」菜单，由侧边栏底部的筛选按钮打开；分组方式是菜单顶部的分段切换，不在这里。 */
export function useSidebarSessionViewMenu(): SidebarSessionViewMenu {
	const { t } = useTranslation("project");
	const [grouping] = useAtom(sidebarSessionGroupingAtom);
	const [sort, setSort] = useAtom(sidebarSessionSortAtom);
	const [layout, setLayout] = useAtom(
		grouping === "status" ? sidebarStatusSectionLayoutAtom : sidebarSectionLayoutAtom,
	);
	const projectFilter = useSidebarProjectFilterModel();
	const tagFilter = useConversationTagFilterModel();
	const filtering = projectFilter.filtering || tagFilter.activeTag !== undefined;
	const items: ContextMenuNode[] = [
		{
			kind: "submenu",
			id: "session-filter",
			label: t("sidebar.view.filter"),
			iconClassName: "icon-[solar--filter-linear]",
			items: projectFilter.menuItems,
		},
		{
			kind: "submenu",
			id: "session-tags",
			label: t("sidebar.view.tags"),
			iconClassName: "icon-[solar--tag-linear]",
			items: tagFilter.menuItems,
		},
		{
			kind: "submenu",
			id: "session-sort",
			label: t("sidebar.view.sort"),
			iconClassName: "icon-[solar--sort-vertical-linear]",
			items: [
				{
					kind: "item",
					id: "sort-updated",
					label: t("sidebar.view.sortUpdated"),
					checked: sort !== "created",
					onSelect: () => setSort(DEFAULT_SIDEBAR_SESSION_SORT),
				},
				{
					kind: "item",
					id: "sort-created",
					label: t("sidebar.view.sortCreated"),
					checked: sort === "created",
					onSelect: () => setSort("created"),
				},
			],
		},
		{
			kind: "submenu",
			id: "session-sections",
			label: t("sidebar.view.sections"),
			iconClassName: "icon-[solar--eye-linear]",
			items: [
				{
					kind: "sortable",
					id: "section-layout",
					items: layout.order.map((id) => ({
						id,
						label: t(SECTION_LABEL_KEYS[id]),
						checked: !layout.hidden.includes(id),
					})),
					reorderHint: t("sidebar.view.sectionReorderHint", {
						keys: `${formatShortcut("alt")} ↑/↓`,
					}),
					onCheckedChange: (id, checked) => setLayout(setSectionVisible(layout, id as SidebarSectionId, checked)),
					onMove: (id, beforeId) =>
						setLayout(moveSection(layout, id as SidebarSectionId, beforeId as SidebarSectionId | null)),
				},
			],
		},
		{ kind: "separator", id: "session-filter-reset-separator" },
		{
			kind: "item",
			id: "session-filter-reset",
			label: t("sidebar.view.filterReset"),
			iconClassName: "icon-[solar--restart-linear]",
			disabled: !filtering,
			onSelect: () => {
				projectFilter.reset();
				tagFilter.activeTag?.onClear();
			},
		},
	];
	return { filtering, items };
}
