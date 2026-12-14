import type { TFunction } from "i18next";
import { describe, expect, it } from "vitest";
import zh from "../../../../shared/i18n/locales/zh/settings.json";
import { translateModelTestError } from "./model-test-error";

const catalog = zh as unknown as Record<string, string>;
const t = ((key: string, params?: Record<string, unknown>) => {
	const template = catalog[key];
	if (template === undefined) return `MISSING:${key}`;
	return template.replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(params?.[name] ?? `{{${name}}}`));
}) as unknown as TFunction<"settings">;

describe("translateModelTestError", () => {
	it("按状态码分流人话，原文只进 detail", () => {
		expect(translateModelTestError({ errorCode: "http-status", status: 401, error: "HTTP 401: bad key" }, t)).toEqual(
			{
				message: "Key 无效或无权访问，请检查 Key 与分组权限",
				detail: "HTTP 401: bad key",
			},
		);
		expect(translateModelTestError({ errorCode: "http-status", status: 403 }, t).message).toContain("Key 无效");
		expect(translateModelTestError({ errorCode: "http-status", status: 404 }, t).message).toContain("模型不存在");
		expect(translateModelTestError({ errorCode: "http-status", status: 429 }, t).message).toContain("限流");
		expect(translateModelTestError({ errorCode: "http-status", status: 503 }, t).message).toContain("503");
		expect(translateModelTestError({ errorCode: "timeout", error: "timeout after 20s" }, t).message).toContain(
			"超时",
		);
		expect(translateModelTestError({ errorCode: "missing-api-key" }, t).message).toContain("API Key");
	});

	it("旧主进程裸英文串也能分流", () => {
		expect(translateModelTestError({ error: "HTTP 429: slow down" }, t).message).toContain("限流");
		expect(translateModelTestError({ error: "timeout after 20s" }, t).message).toContain("超时");
		expect(translateModelTestError({ error: "fetch failed" }, t)).toEqual({
			message: "网络请求失败，请检查网络或代理",
			detail: "fetch failed",
		});
	});
});
