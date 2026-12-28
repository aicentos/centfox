/** 输入草稿 / 历史的纯逻辑（无 jotai、无 DOM），便于单测。 */

export const INPUT_HISTORY_MAX = 50;

export interface SessionInputDraftLike {
	text: string;
	appshot: unknown;
	captures?: readonly unknown[];
	notes?: readonly unknown[];
	attachedImages?: readonly unknown[];
}

export function newSessionInputDraftKey(cwd: string, spaceId?: string): string {
	// 主空间沿用旧 key，升级后草稿不丢；自定义空间各自隔离，切换空间不串草稿。
	return spaceId && spaceId !== "main" ? `new:${cwd}#space:${spaceId}` : `new:${cwd}`;
}

export function isSessionInputDraftEmpty(draft: SessionInputDraftLike): boolean {
	return (
		draft.text.trim().length === 0 &&
		draft.appshot === null &&
		!draft.captures?.length &&
		!draft.notes?.length &&
		!draft.attachedImages?.length
	);
}

/**
 * 追加一条已发送文本。与末条相同则跳过；超出 max 丢最旧。
 */
export function appendInputHistoryEntry(history: readonly string[], text: string, max = INPUT_HISTORY_MAX): string[] {
	const trimmed = text.trim();
	if (!trimmed) return history.length === 0 ? [] : [...history];
	if (history.length > 0 && history[history.length - 1] === trimmed) {
		return [...history];
	}
	const next = [...history, trimmed];
	if (next.length <= max) return next;
	return next.slice(next.length - max);
}
