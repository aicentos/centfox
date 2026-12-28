import type { ContextMenuNode } from "@centfox-org/theme-ui/shared";
import { formatShortcut } from "@shared/lib/platform";
import {
	moveSection,
	type SidebarSectionId,
	setSectionVisible,
	sidebarSectionLayoutAtom,
} from "@shared/store/sidebar-sections";
import {
	DEFAULT_SIDEBAR_SESSION_GROUPING,
	DEFAULT_SIDEBAR_SESSION_SORT,
	sidebarSessionGroupingAtom,
	sidebarSessionSortAtom,
} from "@shared/store/sidebar-session-view-atoms";
import { useAtom } from "jotai";
import { useTranslation } from "react-i18next";
import { useConversationTagFilterModel } from "./useConversationTagFilterModel";

const SECTION_LABEL_KEYS = {
	projects: "sidebar.view.sectionProjects",
	conversations: "sidebar.view.sectionConversations",
	claw: "sidebar.view.sectionClaw",
	archived: "sidebar.view.sectionArchived",
} as const satisfies Record<SidebarSectionId, string>;

/** 侧栏会话的「标签 / 分组方式 / 排序方式 / 展示」菜单，由侧边栏底部的漏斗按钮打开。 */
export function useSidebarSessionViewMenu(): ContextMenuNode[] {
	const { t } = useTranslation("project");
	const [grouping, setGrouping] = useAtom(sidebarSessionGroupingAtom);
	const [sort, setSort] = useAtom(sidebarSessionSortAtom);
	const [layout, setLayout] = useAtom(sidebarSectionLayoutAtom);
	const tagFilter = useConversationTagFilterModel();
	// 还没建过标签时没得选；第一个标签从会话的右键菜单里建。
	const tagMenu: ContextMenuNode[] = tagFilter.hasTags
		? [
				{
					kind: "submenu",
					id: "session-tags",
					label: t("sidebar.view.tags"),
					iconClassName: "icon-[solar--tag-linear]",
					items: tagFilter.menuItems,
				},
			]
		: [];
	return [
		...tagMenu,
		{
			kind: "submenu",
			id: "session-grouping",
			label: t("sidebar.view.grouping"),
			iconClassName: "icon-[solar--layers-minimalistic-linear]",
			items: [
				{
					kind: "item",
					id: "grouping-project",
					label: t("sidebar.view.groupByProject"),
					checked: grouping !== "status",
					onSelect: () => setGrouping(DEFAULT_SIDEBAR_SESSION_GROUPING),
				},
				{
					kind: "item",
					id: "grouping-status",
					label: t("sidebar.view.groupByStatus"),
					checked: grouping === "status",
					onSelect: () => setGrouping("status"),
				},
			],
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
	];
}
