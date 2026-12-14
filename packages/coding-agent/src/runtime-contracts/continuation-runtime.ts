import type { UserMessage } from "@centfox/ai";
import type { ContinuationPolicyContext } from "@centfox/runtime-core/kernel";

export interface CodingAgentContinuationSource {
	collect(context: ContinuationPolicyContext): Promise<readonly UserMessage[]>;
}
