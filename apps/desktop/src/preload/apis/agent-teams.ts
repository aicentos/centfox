import type { IpcRenderer } from "electron";
import type { DesktopApi } from "../api.js";
import { subscribeById } from "./helper.js";

const STREAM_EVENT = "centfox:agent-teams:stream-event";
const CHANGED_EVENT = "centfox:agent-teams:changed";
const MEMBER_MODELS_CHANGED_EVENT = "centfox:agent-teams:member-models-changed";

export function createAgentTeamsApi(ipc: IpcRenderer): Pick<DesktopApi, "agentTeams"> {
	return {
		agentTeams: {
			list: () => ipc.invoke("centfox:agent-teams:list"),
			onChanged: (listener) => {
				const handler = (): void => listener();
				ipc.on(CHANGED_EVENT, handler);
				return () => {
					ipc.removeListener(CHANGED_EVENT, handler);
				};
			},
			onMemberModelsChanged: (listener) => {
				const handler = (_event: unknown, teamId: unknown): void => {
					if (typeof teamId === "string") listener(teamId);
				};
				ipc.on(MEMBER_MODELS_CHANGED_EVENT, handler);
				return () => {
					ipc.removeListener(MEMBER_MODELS_CHANGED_EVENT, handler);
				};
			},
			listBlueprints: () => ipc.invoke("centfox:agent-teams:list-blueprints"),
			createAgent: (input) => ipc.invoke("centfox:agent-teams:create-agent", input),
			updateAgent: (id, input) => ipc.invoke("centfox:agent-teams:update-agent", id, input),
			deleteAgent: (id, input) => ipc.invoke("centfox:agent-teams:delete-agent", id, input),
			previewAgentUpdate: (id) => ipc.invoke("centfox:agent-teams:preview-agent-update", id),
			previewAgentDelete: (id) => ipc.invoke("centfox:agent-teams:preview-agent-delete", id),
			createTeam: (input) => ipc.invoke("centfox:agent-teams:create-team", input),
			updateTeam: (id, input) => ipc.invoke("centfox:agent-teams:update-team", id, input),
			deleteTeam: (id, input) => ipc.invoke("centfox:agent-teams:delete-team", id, input),
			createSession: (teamId) => ipc.invoke("centfox:agent-teams:create-session", teamId),
			createSessionRecord: (teamId, options) =>
				options
					? ipc.invoke("centfox:agent-teams:create-session-record", teamId, options)
					: ipc.invoke("centfox:agent-teams:create-session-record", teamId),
			listSessions: (teamId) => ipc.invoke("centfox:agent-teams:list-sessions", teamId),
			listSidebarConversations: () => ipc.invoke("centfox:agent-teams:list-sidebar-conversations"),
			renameSession: (reference, name) => ipc.invoke("centfox:agent-teams:rename-session", reference, name),
			deleteSession: (reference) => ipc.invoke("centfox:agent-teams:delete-session", reference),
			updateModelSettings: (id, input) => ipc.invoke("centfox:agent-teams:update-model-settings", id, input),
			listMemberModels: (teamId) => ipc.invoke("centfox:agent-teams:list-member-models", teamId),
			setMemberModel: (teamId, memberId, selection) =>
				ipc.invoke("centfox:agent-teams:set-member-model", teamId, memberId, selection),
			setExecutionMode: (id, mode) => ipc.invoke("centfox:agent-teams:set-execution-mode", id, mode),
			getSession: (id) => ipc.invoke("centfox:agent-teams:get-session", id),
			subscribe: (id, handler) =>
				subscribeById(
					ipc,
					"centfox:agent-teams:subscribe",
					STREAM_EVENT,
					"centfox:agent-teams:unsubscribe",
					handler,
					[id],
				),
			abort: (id) => ipc.invoke("centfox:agent-teams:abort", id),
			uploadAvatar: () => ipc.invoke("centfox:agent-teams:upload-avatar"),
			sendMessage: (id, input) => ipc.invoke("centfox:agent-teams:send-message", id, input),
		},
	};
}
