import type { AgentBlueprint, AgentTeamDocument } from "@centfox/agent-team";
import { i18n } from "@shared/i18n";
import type { BlueprintDisplayPlugin } from "../lib/blueprint-display";
import { type AgentCapabilityOption, buildAgentCapabilityOptions } from "../lib/capability-options";

export interface AgentTeamConfigurationResources {
	readonly document: AgentTeamDocument;
	readonly blueprints: readonly AgentBlueprint[];
	readonly capabilities: readonly AgentCapabilityOption[];
	/** 解析插件贡献的角色名，以及说明档案为什么暂时不可用。 */
	readonly plugins: readonly BlueprintDisplayPlugin[];
}

export async function loadAgentTeamConfigurationResources(): Promise<AgentTeamConfigurationResources> {
	const [document, blueprints, skills, skillManifest, mcpConfig, plugins] = await Promise.all([
		window.centfox.agentTeams.list(),
		window.centfox.agentTeams.listBlueprints(),
		window.centfox.skills.list(),
		window.centfox.skills.getMarketManifest(),
		window.centfox.mcp.get(),
		window.centfox.plugins.listAll(),
	]);
	return {
		document,
		blueprints,
		plugins: plugins as readonly BlueprintDisplayPlugin[],
		capabilities: buildAgentCapabilityOptions({
			skills,
			skillManifest,
			mcpConfig,
			plugins,
			locale: i18n.language,
		}),
	};
}
