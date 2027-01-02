import { stat } from "node:fs/promises";
import { resolve } from "node:path";
import type { MessagePort } from "node:worker_threads";
import {
	CompositeRuntimeSessionCatalog,
	CompositeRuntimeSessionFileHistoryReader,
	type SessionHistoryInfo,
} from "@centfox/runtime-core";
import { createDesktopHistoricalSessionFormat, DesktopRuntimeSessionCatalog } from "@centfox/runtime-desktop";
import type { RuntimeConversationSessionRoot } from "@centfox/runtime-node/conversation";
import { FileConversationRuntimeSessionFileHistoryReader } from "@centfox/runtime-node/conversation";
import { type DesktopSessionHistoryInfo, UNAVAILABLE_RUNTIME_SESSION_ACCESS } from "../../shared/session-access.js";
import type { DesktopSessionSearchEvent } from "../../shared/session-search.js";
import { createSessionSearchResultBatcher } from "./session-search-result-batcher.js";
import { SessionSearchService } from "./session-search-service.js";
import type { SessionSearchWorkerRequest } from "./session-search-worker-protocol.js";

export function startSessionSearchWorker(port: Pick<MessagePort, "on" | "postMessage">): void {
	let roots: RuntimeConversationSessionRoot[] = [];
	const historical = createDesktopHistoricalSessionFormat();
	const catalog = new CompositeRuntimeSessionCatalog(
		[historical.sessionCatalog, new DesktopRuntimeSessionCatalog({ resolveRoots: () => roots })],
		resolve,
	);
	const reader = new CompositeRuntimeSessionFileHistoryReader([
		historical.sessionFileHistoryReader,
		new FileConversationRuntimeSessionFileHistoryReader(),
	]);
	const summarize = (session: SessionHistoryInfo): DesktopSessionHistoryInfo => ({
		...session,
		firstMessage: session.firstMessage.slice(0, 200),
		lastMessagePreview: undefined,
		access: UNAVAILABLE_RUNTIME_SESSION_ACCESS,
	});
	const search = new SessionSearchService({
		listSessions: async (source) => (await catalog.listSessions(source.cwd, source.sessionDir)).map(summarize),
		describeSession: async (path, source) => {
			const session = await catalog.describeSession?.(path, source.cwd);
			return session ? summarize(session) : undefined;
		},
		readHistory: (path) => reader.read(path),
		readFingerprint: async (path) => {
			const info = await stat(path);
			return `${info.mtimeMs}:${info.size}`;
		},
	});
	const controllers = new Map<string, AbortController>();
	const emit = (event: DesktopSessionSearchEvent) => port.postMessage(event);
	port.on("message", (message: SessionSearchWorkerRequest) => {
		if (message.type === "invalidate") {
			search.invalidate();
			return;
		}
		if (message.type === "cancel") {
			controllers.get(message.requestId)?.abort();
			return;
		}
		roots = message.roots;
		const { requestId } = message;
		const controller = new AbortController();
		controllers.set(requestId, controller);
		// 每条命中一次 IPC 太贵：先在 worker 侧攒成批，下一轮事件循环统一发。
		const batcher = createSessionSearchResultBatcher((results) => {
			if (!controller.signal.aborted) emit({ requestId, results, done: false });
		});
		void search
			.searchStream(message.request, message.sources, (result) => batcher.push(result), controller.signal)
			.then((summary) => {
				// 结果必须先于 done 到达。
				batcher.flush();
				if (!controller.signal.aborted) emit({ requestId, done: true, ...summary });
			})
			.catch(() => {
				if (!controller.signal.aborted) emit({ requestId, done: true, error: "search-failed" });
			})
			.finally(() => controllers.delete(requestId));
	});
}
