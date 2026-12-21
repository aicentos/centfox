import type { AgentBlueprint, AgentTeamDocument } from "@centfox/agent-team";
import { i18n } from "@shared/i18n";
import type { AgentBlueprint, AgentProfile } from "@/shared/agent-profiles";
import type { BlueprintDisplayPlugin } from "../lib/blueprint-display";
import { type AgentCapabilityOption, buildAgentCapabilityOptions } from "../lib/capability-options";

export interface AgentProfileResources {
	readonly profiles: readonly AgentProfile[];
	readonly blueprints: readonly AgentBlueprint[];
	readonly capabilities: readonly AgentCapabilityOption[];
	/** 解析插件贡献的角色名，以及说明档案为什么暂时不可用。 */
	readonly plugins: readonly BlueprintDisplayPlugin[];
}

export async function loadAgentProfileResources(): Promise<AgentProfileResources> {
	const [profiles, blueprints, skills, skillManifest, mcpConfig, plugins] = await Promise.all([
		window.centfox.agentProfiles.list(),
		window.centfox.agentProfiles.listBlueprints(),
		window.centfox.skills.list(),
		window.centfox.skills.getMarketManifest(),
		window.centfox.mcp.get(),
		window.centfox.plugins.listAll(),
	]);
	return {
		profiles,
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
