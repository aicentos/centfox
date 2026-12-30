import { emitConversationListChanged } from "../conversations/conversation-list-events.js";
=======
import { assertOrdinaryConversationPath } from "../conversations/conversation-ownership-guard.js";
import { getDesktopBusySessionPaths } from "../conversations/desktop-busy-session-paths.js";
>>>>>>> d763f633b1 (feat(desktop): 对齐桌面端会话、工作树与插件能力)
import { readSessionCwdFromHeader } from "../conversations/session-paths.js";
import { getSharedRuntime } from "../runtime.js";
import { getBusySessionPaths } from "../swarm/swarm-activity.js";
import { type HandoffResult, type HandoffTarget, handoffSession } from "./worktree-handoff.js";

/** 把搬会话接到桌面端的运行时与会话列表上（#165），搬完通知侧边栏刷新。 */
export async function handoffDesktopSession(sessionPath: string, target: HandoffTarget): Promise<HandoffResult> {
	const runtime = getSharedRuntime();
	const result = await handoffSession(sessionPath, target, {
<<<<<<< HEAD
		runningSessionPaths: () => getBusySessionPaths(runtime),
		readSessionCwd: readSessionCwdFromHeader,
		relocateSession: (path, cwd) => runtime.relocateSession(path, cwd),
	});
	emitConversationListChanged({ cwd: result.projectCwd, sessionPath });
	return result;
}
