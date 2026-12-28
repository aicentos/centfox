import type { ContextMenuNode } from "@centfox-org/theme-ui/shared";
import {
	DEFAULT_SIDEBAR_SESSION_GROUPING,
	DEFAULT_SIDEBAR_SESSION_SORT,
	sidebarSessionGroupingAtom,
	sidebarSessionSortAtom,
} from "@shared/store/sidebar-session-view-atoms";
import { useAtom } from "jotai";
import { useTranslation } from "react-i18next";

/** 侧栏会话的「分组方式 / 排序方式」两组菜单，由侧边栏底部的漏斗按钮打开。 */
export function useSidebarSessionViewMenu(): ContextMenuNode[] {
	const { t } = useTranslation("project");
	const [grouping, setGrouping] = useAtom(sidebarSessionGroupingAtom);
	const [sort, setSort] = useAtom(sidebarSessionSortAtom);
	return [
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
	];
}
