import { describe, expect, it } from "vitest";
import { classifyError } from "../src/lib/errors";

describe("classifyError 人话化分类", () => {
	it("请求超时结果未知，握手超时确定没送达", () => {
		expect(classifyError(new Error("remote request timed out: session.prompt"))).toMatchObject({
			kind: "timeout",
			definitelyNotSent: false,
			detail: "remote request timed out: session.prompt",
		});
		expect(classifyError(new Error("handshake timed out"))).toMatchObject({
			kind: "timeout",
			definitelyNotSent: true,
		});
	});

	it("link is X 按状态细分且都确定没送达", () => {
		expect(classifyError(new Error("link is peer-offline")).kind).toBe("peer-offline");
		expect(classifyError(new Error("link is reconnecting")).kind).toBe("link-not-ready");
		expect(classifyError(new Error("link is connecting")).kind).toBe("link-not-ready");
		expect(classifyError(new Error("link is replaced")).kind).toBe("replaced");
		expect(classifyError(new Error("link is revoked")).kind).toBe("revoked");
		expect(classifyError(new Error("link is failed")).kind).toBe("revoked");
		for (const status of ["peer-offline", "reconnecting", "replaced", "revoked"]) {
			expect(classifyError(new Error(`link is ${status}`)).definitelyNotSent).toBe(true);
		}
	});

	it("peer offline / transport closed / 连接门控", () => {
		expect(classifyError(new Error("remote peer is offline"))).toMatchObject({
			kind: "peer-offline",
			definitelyNotSent: true,
		});
		expect(classifyError(new Error("remote connection closed"))).toMatchObject({
			kind: "transport-closed",
			definitelyNotSent: false,
		});
		expect(classifyError(new Error("remote peer reconnected")).kind).toBe("transport-closed");
		expect(classifyError(new Error("peer is not authenticated"))).toMatchObject({
			kind: "link-not-ready",
			definitelyNotSent: true,
		});
		expect(classifyError(new Error("remote connection is connecting")).kind).toBe("link-not-ready");
	});

	it("wire 错误码优先分类：超时不报不存在，不存在不报超时", () => {
		const coded = (code: string, message: string) => Object.assign(new Error(message), { code });
		expect(classifyError(coded("request_timeout", "remote request timed out: file.list")).kind).toBe("timeout");
		expect(classifyError(coded("not_found", "File was not found")).kind).toBe("not-found");
		expect(classifyError(coded("forbidden", "This file cannot be viewed")).kind).toBe("file-unavailable");
		expect(classifyError(coded("too_large", "too large")).kind).toBe("file-unavailable");
		expect(classifyError(coded("busy", "busy")).kind).toBe("remote");
	});

	it("桌面业务错误与未知错误保留原文细节", () => {
		expect(classifyError(new Error("remote request failed"))).toMatchObject({ kind: "remote" });
		expect(classifyError(new Error("something odd"))).toMatchObject({
			kind: "unknown",
			detail: "something odd",
			definitelyNotSent: false,
		});
		expect(classifyError("plain string").detail).toBe("plain string");
	});
});
