import { describe, expect, it } from "vitest";
import { buildModelTestRequest, summarizeTestError } from "./test-model";

describe("buildModelTestRequest", () => {
	it("anthropic 格式走 /v1/messages 最小请求", () => {
		const request = buildModelTestRequest(
			{ api: "anthropic-messages", baseUrl: "https://aicentos.com/", apiKey: "sk-test" },
			"claude-sonnet-5",
		);
		expect(request?.url).toBe("https://aicentos.com/v1/messages");
		expect(request?.init.headers).toMatchObject({ "x-api-key": "sk-test", "anthropic-version": "2023-06-01" });
		expect(JSON.parse(String(request?.init.body))).toEqual({
			model: "claude-sonnet-5",
			max_tokens: 1,
			messages: [{ role: "user", content: "OK" }],
		});
	});

	it("openai 格式走 /chat/completions Bearer 最小请求", () => {
		const request = buildModelTestRequest(
			{ api: "openai-completions", baseUrl: "https://aicentos.com/v1", apiKey: "sk-test" },
			"gpt-5",
		);
		expect(request?.url).toBe("https://aicentos.com/v1/chat/completions");
		expect(request?.init.headers).toMatchObject({ authorization: "Bearer sk-test" });
		expect(JSON.parse(String(request?.init.body))).toMatchObject({ model: "gpt-5", max_tokens: 1 });
	});

	it("不支持的协议返回 null", () => {
		expect(buildModelTestRequest({ api: "gemini", baseUrl: "https://x.example", apiKey: "k" }, "m")).toBeNull();
	});
});

describe("summarizeTestError", () => {
	it("摘上游 error.message 并带状态码", () => {
		expect(summarizeTestError(403, JSON.stringify({ error: { message: "model not allowed" } }))).toBe(
			"HTTP 403: model not allowed",
		);
		expect(summarizeTestError(500, "")).toBe("HTTP 500");
	});
});
