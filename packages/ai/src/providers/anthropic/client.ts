import type Anthropic from "@anthropic-ai/sdk";
import { isAnthropicSubscriptionToken } from "../../protocol/index.js";
import { providerAuthenticationError } from "../../provider-kit/index.js";
	const resolvedMaxRetries = resolveProviderMaxRetries(maxRetries);
	const { default: Anthropic } = await loadAnthropicSdk();
	if (model.provider === "github-copilot") {
		const betaFeatures = interleavedThinking ? ["interleaved-thinking-2025-05-14"] : [];
		return new Anthropic({
			apiKey: null,
			authToken: apiKey,
			baseURL: model.gatewayUrl || model.baseUrl,
			dangerouslyAllowBrowser: true,
			defaultHeaders: mergeHeaders(
				{
					accept: "application/json",
					"anthropic-dangerous-direct-browser-access": "true",
					...(betaFeatures.length > 0 ? { "anthropic-beta": betaFeatures.join(",") } : {}),
				},
				model.headers,
				dynamicHeaders,
				optionsHeaders,
			),
			fetch: providerFetch,
			maxRetries: resolvedMaxRetries,
		});
	}

	const betaFeatures = ["fine-grained-tool-streaming-2025-05-14"];
	if (interleavedThinking) betaFeatures.push("interleaved-thinking-2025-05-14");

	return new Anthropic({
		apiKey,
		baseURL: model.gatewayUrl || model.baseUrl,
		dangerouslyAllowBrowser: true,
		defaultHeaders: mergeHeaders(
			{
				accept: "application/json",
				"anthropic-dangerous-direct-browser-access": "true",
				"anthropic-beta": betaFeatures.join(","),
			},
			dynamicHeaders,
			model.headers,
			optionsHeaders,
		),
		fetch: providerFetch,
		maxRetries: resolvedMaxRetries,
	});
}

function mergeHeaders(...headerSources: (Record<string, string> | undefined)[]): Record<string, string> {
	const merged: Record<string, string> = {};
	for (const headers of headerSources) {
		if (headers) Object.assign(merged, headers);
	}
	return merged;
}
