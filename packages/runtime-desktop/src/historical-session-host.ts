import { join } from "node:path";
import { getAgentDir } from "@centfox/coding-agent/config";
import { createNodeLegacySessionHost } from "@centfox/runtime-node/host";

export function createDesktopHistoricalSessionHost(defaultCwd = process.cwd()) {
	return createNodeLegacySessionHost({
		defaultCwd,
		sessionsDirectory: join(getAgentDir(), "sessions"),
	});
}
