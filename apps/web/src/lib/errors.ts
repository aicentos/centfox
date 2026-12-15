/**
 * 错误人话化：连接层抛的是英文技术字符串（timeout / transport closed /
 * link is X / peer offline…），直接直出用户看不懂也不知道下一步。
 * 这里只做分类，文案走 i18n（kind → MessageKey 在 App 层映射），
 * 原始 message 保留为 detail 降级到诊断行，不丢排查信息。
 */

export type ErrorKind =
	/** 请求超时：桌面可能已收到也可能没有，结果未知。 */
	| "timeout"
	/** 桌面离线（relay 明确说 peer 不在线，请求未送达）。 */
	| "peer-offline"
	/** 传输断开/对端重连：请求发到一半断了，结果未知。 */
	| "transport-closed"
	/** 还没连上就发请求（link is connecting/reconnecting/idle）。 */
	| "link-not-ready"
	/** 连接被另一标签页/浏览器顶替。 */
	| "replaced"
	/** 配对被撤销/身份校验失败，需要重新配对。 */
	| "revoked"
	/** 桌面明确返回的业务错误（remote request failed 等）。 */
	| "remote"
	/** 桌面明确说不存在（文件/会话已被删），与超时是两回事。 */
	| "not-found"
	/** 文件超出可预览范围或太大。 */
	| "file-unavailable"
	| "unknown";

export interface ClassifiedError {
	readonly kind: ErrorKind;
	/** 原始技术细节，UI 降级为小字诊断行展示。 */
	readonly detail: string;
	/**
	 * 请求是否确定没有送达桌面：true 时可安全自动重发（排队等上线），
	 * false 时结果未知，自动重发可能让桌面执行两遍，只能人工重试。
	 */
	readonly definitelyNotSent: boolean;
}

export function classifyError(error: unknown): ClassifiedError {
	const detail = error instanceof Error ? error.message : String(error);
	const text = detail.toLowerCase();
	// 协议层把 wire 错误码挂在 error.code 上：有码先按码分，
	// 超时别报成「文件被删」，不存在也别报成超时。
	const code =
		typeof error === "object" && error !== null && "code" in error && typeof error.code === "string"
			? error.code
			: undefined;
	if (code === "request_timeout") return { kind: "timeout", detail, definitelyNotSent: false };
	if (code === "not_found") return { kind: "not-found", detail, definitelyNotSent: false };
	if (code === "forbidden" || code === "too_large" || code === "file_changed") {
		return { kind: "file-unavailable", detail, definitelyNotSent: false };
	}
	if (code === "transport_closed") return { kind: "transport-closed", detail, definitelyNotSent: false };
	if (code === "unauthorized" || code === "approval_rejected") {
		return { kind: "revoked", detail, definitelyNotSent: true };
	}
	if (code) return { kind: "remote", detail, definitelyNotSent: false };

	// supervisor 的门控：没上线根本没发出去。
	const linkGate = /^link is (\S+)$/.exec(text);
	if (linkGate) {
		const status = linkGate[1];
		if (status === "peer-offline") return { kind: "peer-offline", detail, definitelyNotSent: true };
		if (status === "replaced") return { kind: "replaced", detail, definitelyNotSent: true };
		if (status === "revoked" || status === "failed") return { kind: "revoked", detail, definitelyNotSent: true };
		return { kind: "link-not-ready", detail, definitelyNotSent: true };
	}

	if (text.includes("timed out") || text.includes("timeout")) {
		// 握手超时是连接没建起来（没发业务请求）；请求超时则结果未知。
		const handshake = text.includes("handshake");
		return { kind: "timeout", detail, definitelyNotSent: handshake };
	}
	if (text.includes("peer is offline") || text.includes("peer offline") || text.includes("desktop offline")) {
		return { kind: "peer-offline", detail, definitelyNotSent: true };
	}
	if (text.includes("connection replaced") || text.includes("replaced")) {
		return { kind: "replaced", detail, definitelyNotSent: true };
	}
	if (
		text.includes("unauthorized") ||
		text.includes("approval_rejected") ||
		text.includes("revoked") ||
		text.includes("identity")
	) {
		return { kind: "revoked", detail, definitelyNotSent: true };
	}
	// 连接层门控（request 前的 state 检查）：同样没发出去。
	if (text.startsWith("remote connection is ") || text.includes("peer is not authenticated")) {
		return { kind: "link-not-ready", detail, definitelyNotSent: true };
	}
	if (
		text.includes("connection closed") ||
		text.includes("transport") ||
		text.includes("peer reconnected") ||
		text.includes("socket") ||
		text.includes("websocket") ||
		text.includes("closed")
	) {
		return { kind: "transport-closed", detail, definitelyNotSent: false };
	}
	if (text.includes("remote request failed")) {
		return { kind: "remote", detail, definitelyNotSent: false };
	}
	return { kind: "unknown", detail, definitelyNotSent: false };
}
