/** 阅读进度 0..1：文档比视口短时视为读完。 */
export function readingProgress(scrollY: number, documentHeight: number, viewportHeight: number): number {
	const scrollable = documentHeight - viewportHeight;
	if (scrollable <= 0) return 1;
	return Math.min(1, Math.max(0, scrollY / scrollable));
}

/**
 * scrollspy：给定各标题距文档顶部的偏移（升序）与当前判定线位置，
 * 返回最后一个已越过判定线的标题下标；都还没到则返回 -1。
 */
export function pickActiveHeading(headingOffsets: readonly number[], probeY: number): number {
	let active = -1;
	for (let i = 0; i < headingOffsets.length; i++) {
		if (headingOffsets[i] <= probeY) active = i;
		else break;
	}
	return active;
}
