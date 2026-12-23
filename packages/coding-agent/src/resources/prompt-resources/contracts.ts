import type { EcosystemHookContributionSource } from "@centfox/ecosystem-adapter";
import type { PromptResourceRef } from "@centfox/runtime-core";
import type { SessionResourceRuntime } from "../index.js";
import type { SkillProvenance } from "../skills/contracts.js";

export interface ParsedSkillBlock {
	name: string;
	location: string;
	content: string;
	userMessage: string | undefined;
}

export interface PromptResourceExpansion {
	text: string;
	skillInjection?: string;
	/** The skill this expansion loaded, for deferred-tool activation. */
	skill?: { name: string; body: string; provenance?: SkillProvenance };
	promptResourceHookContribution?: EcosystemHookContributionSource;
	/** 多技能展开时按请求顺序收集的 hook 贡献。 */
	promptResourceHookContributions?: readonly EcosystemHookContributionSource[];
	/** @deprecated Use promptResourceHookContribution. */
	skillHookContribution?: EcosystemHookContributionSource;
	promptRef?: PromptResourceRef;
}

export interface PromptResourceExpansionDependencies {
	resourceLoader: Pick<SessionResourceRuntime, "getSkills">;
	emitError?: (error: { extensionPath: string; event: string; error: string }) => void;
}
