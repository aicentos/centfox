import { join } from "node:path";
import { getCentfoxHomePath } from "@centfox/action-rpc";
import { ipcMain } from "electron";
import type { AgentTeamRetirementNotice } from "../../shared/agent-team-retirement.js";
import { takeAgentTeamRetirementNotice } from "../agent-team-retirement/agent-team-retirement-report.js";
import { whenAgentTeamsRetired } from "../agent-team-retirement/agent-team-retirement-startup.js";

const CHANNELS = {
	TAKE_NOTICE: "centfox:agent-team-retirement:take-notice",
} as const;

export function registerAgentTeamRetirementIpc(): () => void {
	ipcMain.handle(CHANNELS.TAKE_NOTICE, async (): Promise<AgentTeamRetirementNotice | null> => {
		await whenAgentTeamsRetired();
		return takeAgentTeamRetirementNotice(join(getCentfoxHomePath(), "archive", "agent-team"));
	});
	return () => {
		ipcMain.removeHandler(CHANNELS.TAKE_NOTICE);
	};
}
