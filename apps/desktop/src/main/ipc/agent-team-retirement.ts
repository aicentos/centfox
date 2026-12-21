import { join } from "node:path";
import { getCentfoxHomePath } from "@centfox/action-rpc";
import { ipcMain } from "electron";
import type { AgentProfileRetirementNotice } from "../../shared/agent-profile-retirement.js";
import type { AgentTeamRetirementNotice } from "../../shared/agent-team-retirement.js";
import { takeAgentProfileRetirementNotice } from "../agent-team-retirement/agent-profile-retirement-report.js";
import { takeAgentTeamRetirementNotice } from "../agent-team-retirement/agent-team-retirement-report.js";
import { whenLegacyAgentDataRetired } from "../agent-team-retirement/agent-team-retirement-startup.js";

const CHANNELS = {
	TAKE_NOTICE: "centfox:agent-team-retirement:take-notice",
	TAKE_PROFILE_NOTICE: "centfox:agent-team-retirement:take-profile-notice",
} as const;

export function registerAgentTeamRetirementIpc(): () => void {
	ipcMain.handle(CHANNELS.TAKE_NOTICE, async (): Promise<AgentTeamRetirementNotice | null> => {
		await whenLegacyAgentDataRetired();
		return takeAgentTeamRetirementNotice(join(getCentfoxHomePath(), "archive", "agent-team"));
	});
	ipcMain.handle(CHANNELS.TAKE_PROFILE_NOTICE, async (): Promise<AgentProfileRetirementNotice | null> => {
		await whenLegacyAgentDataRetired();
		return takeAgentProfileRetirementNotice(join(getCentfoxHomePath(), "archive", "agent-profiles"));
	});
	return () => {
		ipcMain.removeHandler(CHANNELS.TAKE_NOTICE);
		ipcMain.removeHandler(CHANNELS.TAKE_PROFILE_NOTICE);
	};
}
