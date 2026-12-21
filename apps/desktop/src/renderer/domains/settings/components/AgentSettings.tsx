import { AgentSettingsView } from "./AgentSettingsView";
import { useImageGenerationSettingsModel } from "./useImageGenerationSettingsModel";
import { useVideoGenerationSettingsModel } from "./useVideoGenerationSettingsModel";
import { useAgentSettingsModel } from "./useAgentSettingsModel";
import { useRuntimeConfigurationModel } from "./useRuntimeConfigurationModel";
import { useSessionAssistanceSettingsModel } from "./useSessionAssistanceSettingsModel";
import { useSettingsPageHeader } from "./useSettingsPageHeader";

export function AgentSettings(): JSX.Element {
	return (
		<AgentSettingsView
			model={useAgentSettingsModel()}
			imageGeneration={useImageGenerationSettingsModel()}
			videoGeneration={useVideoGenerationSettingsModel()}
			runtimeConfiguration={useRuntimeConfigurationModel()}
			sessionAssistance={useSessionAssistanceSettingsModel()}
		/>
	);
}
