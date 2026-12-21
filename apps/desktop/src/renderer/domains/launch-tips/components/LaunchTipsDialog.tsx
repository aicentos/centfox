import { useThemeComponent } from "@centfox-org/theme-sdk";
import { LaunchTipsDialogView } from "@centfox-org/theme-ui/overlays";
import { useLaunchTipsDialogModel } from "../hooks/useLaunchTipsDialogModel";

export function LaunchTipsDialog(): JSX.Element {
	const model = useLaunchTipsDialogModel();
	const ThemedLaunchTipsDialogView = useThemeComponent(
		"root.launchTipsDialogView",
		LaunchTipsDialogView,
	);
	return <ThemedLaunchTipsDialogView {...model} />;
}
