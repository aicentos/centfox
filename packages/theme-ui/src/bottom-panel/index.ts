import type { ThemeSurfaceConfig } from "@centfox-org/theme-sdk";

declare module "@centfox-org/theme-sdk" {
	interface ThemeSurfaceRegistry {
		readonly "bottomPanel.panel"?: ThemeSurfaceConfig;
	}
}

export type {
	BottomPanelEmptyChoice,
	BottomPanelEmptyPickerProps,
	BottomPanelEmptyStateProps,
	BottomPanelFrameProps,
	BottomPanelPillsViewProps,
	BottomPanelTabStatus,
	BottomPanelTabStripLabels,
	BottomPanelTabStripViewProps,
	BottomPanelTabViewModel,
} from "./BottomPanelView";
export {
	BottomPanelEmptyPicker,
	BottomPanelEmptyState,
	BottomPanelFrame,
	BottomPanelPillsView,
	BottomPanelTabStripView,
} from "./BottomPanelView";
