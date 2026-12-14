import {
	createKnowledgeProcessingSessionFactory,
	type KnowledgeProcessingSessionFactory,
} from "@centfox/coding-agent/composition";
import { getAgentDir } from "@centfox/coding-agent/config";
import type { CodingAgentModelRuntime } from "@centfox/coding-agent/host-services";
import { detectWorkspaceFacts, probeWorkspaceSignals } from "@centfox/coding-agent/model-context";
import {
	createDesktopCodingAgentSessionExecutionEnvironment,
	createDesktopCodingAgentToolEnvironment,
	createDesktopResultArtifactRuntime,
} from "@centfox/runtime-desktop";
import { nodeModelInputImageProcessor, nodeWorkspaceFactsFileSource } from "@centfox/runtime-node/coding";
import { createFileConversationPersistence } from "@centfox/runtime-node/conversation";
import { createNodeKnowledgeRuntime } from "@centfox/runtime-node/host";
import { createDesktopPromptRuntimeSources } from "../agent-runtime/resource-runtime.js";
import { getKnowledgeRoot } from "./knowledge-layout.js";

export interface DesktopKnowledgeProcessingSessionFactoryOptions {
	readonly getModelRegistry: () => CodingAgentModelRuntime;
}

/** Knowledge Processing 保留独立的场景装配边界，并复用宿主提供的模型与工具服务。 */
export function createDesktopKnowledgeProcessingSessionFactory(
	options: DesktopKnowledgeProcessingSessionFactoryOptions,
): KnowledgeProcessingSessionFactory {
	const resultArtifacts = createDesktopResultArtifactRuntime(getAgentDir());
	return createKnowledgeProcessingSessionFactory({
		getModelRegistry: options.getModelRegistry,
		createConversationPersistence: ({ conversationDir }) => createFileConversationPersistence(conversationDir),
		createToolEnvironment: createDesktopCodingAgentToolEnvironment,
		createSessionExecutionEnvironment: createDesktopCodingAgentSessionExecutionEnvironment,
		createPromptRuntimeSources: createDesktopPromptRuntimeSources,
		codingToolResultPolicy: resultArtifacts.codingToolResultPolicy,
		modelInputImageProcessor: nodeModelInputImageProcessor,
		knowledgeRuntime: createNodeKnowledgeRuntime(getKnowledgeRoot()),
		resolveWorkspaceFacts: (cwd) =>
			detectWorkspaceFacts(cwd, (root) => probeWorkspaceSignals(root, nodeWorkspaceFactsFileSource)),
	});
}
