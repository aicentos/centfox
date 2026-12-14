import { net } from "electron";
import { getDesktopModelSettingsService } from "./model-settings-host.js";

/**
 * 单模型真实可用性测试：按服务商协议发一条最小补全请求（max_tokens=1），
 * 而不是旧 probe 的「origin 可达」。批量测试由渲染层并发调度逐个调用。
 * key 只在主进程内使用，错误摘要不含 key。
 */

/** 结构化失败码：渲染层据此出人话文案，主进程不产出面向用户的文案。 */
export type ModelTestErrorCode =
	| "provider-not-found"
	| "missing-base-url"
	| "missing-api-key"
	| "unsupported-api"
	| "http-status"
	| "timeout"
	| "network";

export interface ModelTestResult {
	ok: boolean;
	durationMs: number;
	errorCode?: ModelTestErrorCode;
	/** errorCode 为 http-status 时的上游状态码。 */
	status?: number;
	/** 技术细节原文（上游错误摘要/网络错误），只进 title 等降级展示。 */
	error?: string;
}

interface TestTarget {
	api: string;
	baseUrl: string;
	apiKey: string;
	headers?: Record<string, string>;
}

const TEST_TIMEOUT_MS = 20_000;
const TEST_PROMPT = "OK";

type FetchImpl = (url: string, init: RequestInit) => Promise<Response>;

/** 按协议构造最小测试请求；不支持的协议返回 null。纯函数，便于单测请求形状。 */
export function buildModelTestRequest(target: TestTarget, modelId: string): { url: string; init: RequestInit } | null {
	const base = target.baseUrl.replace(/\/+$/, "");
	if (target.api === "anthropic-messages") {
		return {
			url: `${base}/v1/messages`,
			init: {
				method: "POST",
				headers: {
					...target.headers,
					"content-type": "application/json",
					"x-api-key": target.apiKey,
					"anthropic-version": "2023-06-01",
				},
				body: JSON.stringify({
					model: modelId,
					max_tokens: 1,
					messages: [{ role: "user", content: TEST_PROMPT }],
				}),
			},
		};
	}
	if (target.api === "openai-completions" || target.api === "openai-responses") {
		const isResponses = target.api === "openai-responses";
		return {
			url: isResponses ? `${base}/responses` : `${base}/chat/completions`,
			init: {
				method: "POST",
				headers: {
					...target.headers,
					"content-type": "application/json",
					authorization: `Bearer ${target.apiKey}`,
				},
				body: JSON.stringify(
					isResponses
						? { model: modelId, max_output_tokens: 1, input: TEST_PROMPT }
						: { model: modelId, max_tokens: 1, messages: [{ role: "user", content: TEST_PROMPT }] },
				),
			},
		};
	}
	return null;
}

/** 从上游错误响应里摘一句可读摘要（截断、防 key 泄漏由调用方保证不传入）。 */
export function summarizeTestError(status: number, bodyText: string): string {
	let detail = "";
	try {
		const parsed = JSON.parse(bodyText) as { error?: { message?: unknown } | string; message?: unknown };
		const raw =
			typeof parsed.error === "string"
				? parsed.error
				: typeof parsed.error?.message === "string"
					? parsed.error.message
					: typeof parsed.message === "string"
						? parsed.message
						: "";
		detail = raw.trim();
	} catch {
		detail = bodyText.trim();
	}
	detail = detail.replace(/\s+/g, " ").slice(0, 160);
	return detail ? `HTTP ${status}: ${detail}` : `HTTP ${status}`;
}

export async function testProviderModel(
	providerId: string,
	modelId: string,
	fetchImpl: FetchImpl = (url, init) => net.fetch(url, init),
	now: () => number = Date.now,
): Promise<ModelTestResult> {
	const startedAt = now();
	const done = (
		ok: boolean,
		failure?: { errorCode: ModelTestErrorCode; status?: number; error?: string },
	): ModelTestResult => ({
		ok,
		durationMs: Math.max(0, now() - startedAt),
		...(failure ? failure : {}),
	});
	const config = await getDesktopModelSettingsService().getConfig();
	const provider = config.providers[providerId];
	if (!provider) return done(false, { errorCode: "provider-not-found" });
	if (!provider.baseUrl) return done(false, { errorCode: "missing-base-url" });
	if (!provider.apiKey) return done(false, { errorCode: "missing-api-key" });
	const model = provider.models?.find((entry) => entry.id === modelId);
	const request = buildModelTestRequest(
		{
			api: model?.api ?? provider.api ?? "",
			baseUrl: provider.baseUrl,
			apiKey: provider.apiKey,
			headers: provider.headers,
		},
		model?.modelId ?? modelId,
	);
	if (!request) return done(false, { errorCode: "unsupported-api", error: model?.api ?? provider.api ?? "(none)" });
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), TEST_TIMEOUT_MS);
	try {
		const response = await fetchImpl(request.url, { ...request.init, signal: controller.signal });
		if (response.ok) {
			// 消费响应体，避免连接悬挂；内容不关心。
			await response.text().catch(() => "");
			return done(true);
		}
		const bodyText = await response.text().catch(() => "");
		return done(false, {
			errorCode: "http-status",
			status: response.status,
			error: summarizeTestError(response.status, bodyText),
		});
	} catch (err) {
		if (err instanceof Error && err.name === "AbortError") {
			return done(false, { errorCode: "timeout", error: `timeout after ${TEST_TIMEOUT_MS / 1000}s` });
		}
		const message = err instanceof Error ? err.message : String(err);
		return done(false, { errorCode: "network", error: message.slice(0, 200) });
	} finally {
		clearTimeout(timer);
	}
}
