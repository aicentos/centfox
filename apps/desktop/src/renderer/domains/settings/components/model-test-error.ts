import type { ModelTestResult } from "@preload/api.js";
import type { TFunction } from "i18next";

/**
 * 把主进程的模型测试结构化错误翻成人话；上游原文只作为技术细节（title）降级。
 * 旧主进程只回裸英文 error 串时，从串里认状态码/超时兜底。
 */
export function translateModelTestError(
	result: Pick<ModelTestResult, "errorCode" | "status" | "error">,
	t: TFunction<"settings">,
): { message: string; detail?: string } {
	const detail = result.error?.trim() ? result.error.trim() : undefined;
	const status = result.status ?? legacyStatus(detail);
	const key = errorKey(result.errorCode, status, detail);
	return { message: t(key, { status: status ?? "" }), ...(detail ? { detail } : {}) };
}

function legacyStatus(detail: string | undefined): number | undefined {
	const match = detail?.match(/^HTTP (\d{3})\b/);
	return match ? Number(match[1]) : undefined;
}

type ModelTestErrorKey =
	| "modelTestErrorInvalidKey"
	| "modelTestErrorNotFound"
	| "modelTestErrorRateLimited"
	| "modelTestErrorServerError"
	| "modelTestErrorHttpStatus"
	| "modelTestErrorTimeout"
	| "modelTestErrorNetwork"
	| "modelTestErrorMissingKey"
	| "modelTestErrorMissingBaseUrl"
	| "modelTestErrorProviderNotFound"
	| "modelTestErrorUnsupportedApi"
	| "modelTestErrorGeneric";

function errorKey(
	code: ModelTestResult["errorCode"],
	status: number | undefined,
	detail: string | undefined,
): ModelTestErrorKey {
	switch (code) {
		case "missing-api-key":
			return "modelTestErrorMissingKey";
		case "missing-base-url":
			return "modelTestErrorMissingBaseUrl";
		case "provider-not-found":
			return "modelTestErrorProviderNotFound";
		case "unsupported-api":
			return "modelTestErrorUnsupportedApi";
		case "timeout":
			return "modelTestErrorTimeout";
		case "network":
			return "modelTestErrorNetwork";
		case "http-status":
			return httpStatusKey(status);
		default:
			// 旧主进程裸串兜底：认得出状态码/超时就分流，否则按网络失败提示。
			if (status !== undefined) return httpStatusKey(status);
			if (detail && /timeout/i.test(detail)) return "modelTestErrorTimeout";
			if (detail && /missing api key/i.test(detail)) return "modelTestErrorMissingKey";
			return detail ? "modelTestErrorNetwork" : "modelTestErrorGeneric";
	}
}

function httpStatusKey(status: number | undefined): ModelTestErrorKey {
	if (status === 401 || status === 403) return "modelTestErrorInvalidKey";
	if (status === 404) return "modelTestErrorNotFound";
	if (status === 429) return "modelTestErrorRateLimited";
	if (status !== undefined && status >= 500) return "modelTestErrorServerError";
	return "modelTestErrorHttpStatus";
}
