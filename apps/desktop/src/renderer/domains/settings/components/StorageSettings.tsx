import { StorageSettingsView } from "@centfox-org/theme-ui/settings";
import { SessionTransferSection } from "./SessionTransferSection";
import { useStorageSettingsModel } from "./useStorageSettingsModel";
import { useSettingsPageHeader } from "./useSettingsPageHeader";
import { useWorktreeCleanupSettingsModel } from "./useWorktreeCleanupSettingsModel";

export function StorageSettings(): JSX.Element {
	const model = useStorageSettingsModel();
	const autoCleanup = useWorktreeCleanupSettingsModel();
	useSettingsPageHeader({ title: model.labels.title, description: model.labels.description });
	return (
		<div className="space-y-4">
			<StorageSettingsView {...model} autoCleanup={autoCleanup} />
			<SessionTransferSection />
		</div>
	);
}
