import { StorageSettingsView } from "@centfox-org/theme-ui/settings";
import { SessionTransferSection } from "./SessionTransferSection";
import { useStorageSettingsModel } from "./useStorageSettingsModel";

export function StorageSettings(): JSX.Element {
	return (
		<div className="space-y-4">
			<StorageSettingsView {...useStorageSettingsModel()} />
			<SessionTransferSection />
		</div>
	);
}
