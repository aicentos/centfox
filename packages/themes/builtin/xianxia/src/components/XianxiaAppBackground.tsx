import { useSystemInfo } from "@centfox-org/theme-sdk";
import { AppBackground, type AppBackgroundProps } from "@centfox-org/theme-ui";
import { cn } from "@centfox-org/ui";
import type { JSX } from "react";

export function XianxiaAppBackground({
	className,
	...props
}: AppBackgroundProps): JSX.Element {
	const systemInfo = useSystemInfo();

	return (
		<AppBackground
			className={cn(className, systemInfo.isMac && "xianxia-app-background-edge-to-edge")}
			{...props}
		/>
	);
}
