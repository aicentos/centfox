/**
 * Known adaptive-generation Claude models never receive `{ type: "disabled" }` in the first place
 * (request.ts sends adaptive at low effort instead). This set is the fallback for models outside
 * that recognition — a newer or relay-renamed ID that still rejects `disabled` and accepts only
 * adaptive thinking or no `thinking` field: it joins the set the first time it rejects `disabled`,
 * the request is resent without the field, and later requests omit it directly.
 */
const modelsRejectingDisabledThinking = new Set<string>();

export function canDisableThinking(modelId: string): boolean {
	return !modelsRejectingDisabledThinking.has(modelId);
}

export function rememberDisabledThinkingRejected(modelId: string): void {
	modelsRejectingDisabledThinking.add(modelId);
}

export function isDisabledThinkingRejection(error: unknown): boolean {
	// Relays phrase the same rejection two ways: "requires adaptive thinking" and
	// `"thinking.type.disabled" is not supported for this model` (sometimes wrapped as HTTP 429).
	return (
		error instanceof Error &&
		/requires adaptive thinking|thinking\.type\.disabled\W{0,3}is not supported/i.test(error.message)
	);
}
