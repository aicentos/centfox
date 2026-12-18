import { describe, expect, it } from "vitest";
import { classifyModelKind, isChatModelKind } from "./model-kind";

describe("classifyModelKind", () => {
	it("对话模型（含 Claude/Codex 以外系列）归 chat", () => {
		for (const id of [
			"claude-sonnet-4-5",
			"gpt-5.1-codex",
			"o3",
			"gemini-2.5-pro",
			"deepseek-v4-pro",
			"qwen3-max",
			"grok-4",
			"kimi-k2",
			"glm-4.6",
			"llama-3.3-70b",
		]) {
			expect(classifyModelKind(id), id).toBe("chat");
		}
	});

	it("非对话模型按 id 分到各自类型，不再被过滤", () => {
		expect(classifyModelKind("text-embedding-3-small")).toBe("embedding");
		expect(classifyModelKind("bge-m3")).toBe("embedding");
		expect(classifyModelKind("qwen3-reranker-8b")).toBe("rerank");
		expect(classifyModelKind("omni-moderation-latest")).toBe("moderation");
		expect(classifyModelKind("dall-e-3")).toBe("image");
		expect(classifyModelKind("gpt-image-1")).toBe("image");
		expect(classifyModelKind("imagen-4.0-generate-001")).toBe("image");
		expect(classifyModelKind("grok-imagine-image")).toBe("image");
		expect(classifyModelKind("wanx2.1-t2i-turbo")).toBe("image");
		expect(classifyModelKind("sora-2")).toBe("video");
		expect(classifyModelKind("veo-3.0-generate-001")).toBe("video");
		expect(classifyModelKind("grok-imagine-video")).toBe("video");
		expect(classifyModelKind("wan2.2-t2v-plus")).toBe("video");
		expect(classifyModelKind("whisper-1")).toBe("audio");
		expect(classifyModelKind("gpt-4o-mini-tts")).toBe("audio");
		expect(classifyModelKind("gpt-4o-realtime-preview")).toBe("audio");
		expect(classifyModelKind("lyria-2")).toBe("audio");
		expect(classifyModelKind("o3-deep-research")).toBe("other");
		expect(classifyModelKind("jev-1.14")).toBe("other");
	});

	it("上游显式 type / 输出模态 / 生成方法优先于 id 规律", () => {
		expect(classifyModelKind("mystery-1", { type: "embedding" })).toBe("embedding");
		expect(classifyModelKind("mystery-2", { type: "decision" })).toBe("other");
		expect(classifyModelKind("mystery-3", { outputModalities: ["image"] })).toBe("image");
		expect(classifyModelKind("mystery-4", { outputModalities: ["text", "image"] })).toBe("chat");
		expect(classifyModelKind("text-embedding-004", { generationMethods: ["embedContent"] })).toBe("embedding");
		expect(classifyModelKind("imagen-4", { generationMethods: ["predict"] })).toBe("image");
		expect(classifyModelKind("aqa", { generationMethods: ["generateAnswer"] })).toBe("other");
		expect(classifyModelKind("gemini-2.5-pro", { generationMethods: ["generateContent", "countTokens"] })).toBe(
			"chat",
		);
	});

	it("缺省 kind 视为对话模型（手搓配置与旧数据）", () => {
		expect(isChatModelKind(undefined)).toBe(true);
		expect(isChatModelKind("chat")).toBe(true);
		expect(isChatModelKind("image")).toBe(false);
	});
});
