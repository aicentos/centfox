import { memo } from "react";
import { useThemeRegion } from "@centfox-org/theme-sdk";
import { usePageHeaderModel } from "@centfox-org/theme-sdk/app-shell";
import { DefaultPageHeader } from "@centfox-org/theme-ui/app-shell/DefaultPageHeader";
import { WindowControls } from "@shared/app-shell/window-controls";
import type { PageHeaderProps } from "./types";

export { DefaultPageHeader } from "@centfox-org/theme-ui/app-shell/DefaultPageHeader";

export const PageHeader = memo(function PageHeader(props: PageHeaderProps): JSX.Element {
	const model = usePageHeaderModel(props);
	const ThemePageHeader = useThemeRegion("app.pageHeader");
	if (ThemePageHeader) {
		return <ThemePageHeader {...props} model={model} />;
	}
	return <DefaultPageHeader {...props} model={model} windowControls={<WindowControls />} />;
});
