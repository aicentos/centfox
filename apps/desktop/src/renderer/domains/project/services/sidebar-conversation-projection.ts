import type { SessionInfo } from "@shared/store/atoms";
import { type SpaceState, spaceOf } from "@shared/store/spaces";

export type SidebarConversationInfo = {
	readonly kind: "conversation";
	/** 平铺列表里标注所属项目名等次要信息；分组列表不填。 */
	readonly titleExtra?: string;
} & SessionInfo;

export interface SidebarConversationIdentity {
	readonly key: string;
	readonly label: string;
}

export interface SidebarConversationIdentityLabels {
	readonly conversationLabel?: string;
}

const projectionCache = new WeakMap<readonly SessionInfo[], SidebarConversationInfo[]>();

/** 侧栏里的会话，最近改动的在前。同一来源数组复用同一投影，避免整列重渲染。 */
export function projectSidebarConversations(sessions: readonly SessionInfo[]): SidebarConversationInfo[] {
	const cached = projectionCache.get(sessions);
	if (cached) return cached;
	const projected = sessions
		.map((session): SidebarConversationInfo => ({ ...session, kind: "conversation" }))
		.sort((left, right) => right.modifiedAt - left.modifiedAt);
	projectionCache.set(sessions, projected);
	return projected;
}

/** 只保留归属当前工作空间的会话；未单独归属的落在主空间。 */
export function sessionsInSelectedSpace(
	sessions: readonly SidebarConversationInfo[],
	spaces: SpaceState,
): SidebarConversationInfo[] {
	return sessions.filter(
		(session) => spaceOf(spaces, { kind: "conversation", key: session.path }) === spaces.selected,
	);
}

export function sidebarConversationKey(session: SidebarConversationInfo): string {
	return `conversation:${session.path}`;
}

export function sidebarConversationIdentity(
	session: SidebarConversationInfo,
	labels: SidebarConversationIdentityLabels,
): SidebarConversationIdentity {
	return { key: sidebarConversationKey(session), label: labels.conversationLabel ?? session.firstMessage };
}

export function isSidebarConversationActive(session: SidebarConversationInfo, activeSessionPath: string): boolean {
	return activeSessionPath === session.path;
}
