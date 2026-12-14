import type { SidebarNavItemButton, SidebarNavigationProps } from "@centfox-org/theme-ui/sidebar";
import type { ComponentType } from "react";

export type {
	NavIndicatorBounds,
	SidebarNavItem,
} from "@centfox-org/theme-sdk/sidebar";
export type { SidebarNavItemButtonProps, SidebarNavigationProps } from "@centfox-org/theme-ui/sidebar";
export { SidebarNavItemButton, SidebarNavigation } from "@centfox-org/theme-ui/sidebar";

declare module "@centfox-org/theme-sdk" {
	interface ThemeComponentRegistry {
		readonly "sidebar.navItem"?: typeof SidebarNavItemButton;
		readonly "sidebar.navigation"?: ComponentType<SidebarNavigationProps>;
	}
}
