import { getExportTemplateDir } from "@centfox/coding-agent/config";
import { createCodingAgentHtmlExportRuntime } from "@centfox/coding-agent/export-html";
import { parseCodingAgentHistoricalSessionDocument } from "@centfox/coding-agent/historical-sessions";
import { createNodeHtmlExportFileAdapters, nodeSyncTextFileSource } from "@centfox/runtime-node/host";

export function createCliCodingAgentHtmlExportRuntime() {
	return createCodingAgentHtmlExportRuntime(
		createNodeHtmlExportFileAdapters({
			templateDirectory: getExportTemplateDir(),
			readLegacySession: (path) => parseCodingAgentHistoricalSessionDocument(nodeSyncTextFileSource.read(path)),
		}),
	);
}
