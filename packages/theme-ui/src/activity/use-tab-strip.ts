import {
	type PointerEvent as ReactPointerEvent,
	type WheelEvent as ReactWheelEvent,
	type RefObject,
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { hasReachedTabDragDistance, moveTabKey } from "../shared/tab-drag";

/** 拖到离边缘这么近时，标签条跟着滚动。 */
		if (target.left < box.left + EDGE_SCROLL_ZONE) strip.scrollLeft -= box.left + EDGE_SCROLL_ZONE - target.left;
		else if (target.right > box.right - EDGE_SCROLL_ZONE) {
			strip.scrollLeft += target.right - box.right + EDGE_SCROLL_ZONE;
		}
	}, []);

	// biome-ignore lint/correctness/useExhaustiveDependencies: 切换标签、标签增减时重新露出当前标签
	useLayoutEffect(() => {
		revealActive();
		measure();
	}, [activeKey, measure, revealActive, tabCount]);

	useEffect(() => {
		const strip = stripRef.current;
		if (!strip || typeof ResizeObserver === "undefined") return;
		const observer = new ResizeObserver(() => {
			revealActive();
			measure();
		});
		observer.observe(strip);
		return () => observer.disconnect();
	}, [measure, revealActive]);

	/** 普通鼠标只有竖向滚轮，在标签条上换成横向。 */
	const onWheel = useCallback((event: ReactWheelEvent<HTMLDivElement>) => {
		if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) event.currentTarget.scrollLeft += event.deltaY;
	}, []);

	return { stripRef, overflow, onScroll: measure, onWheel };
}

/** 标签间距，与标签条的 `gap-2` 一致。 */
const TAB_GAP = 8;
/** 让位与归位的时长。 */
const SHIFT_MS = 160;

interface TabSlot {
	readonly key: string;
	readonly element: HTMLElement;
	readonly left: number;
	readonly width: number;
}

/**
 * 被拖标签此刻该落在第几格：它的前缘越过谁的中线，谁就让位。
 * 只按起拖时的位置算，不看已经滑开的位置，所以宽窄不一也不会来回抖。
 */
export function tabDropIndex(
	slots: readonly { readonly left: number; readonly width: number }[],
	from: number,
	offset: number,
): number {
	const dragged = slots[from];
	if (!dragged) return from;
	const left = dragged.left + offset;
	const right = left + dragged.width;
	let to = from;
	slots.forEach((slot, index) => {
		const center = slot.left + slot.width / 2;
		if (index > from && right > center) to += 1;
		if (index < from && left < center) to -= 1;
	});
	return to;
}

export interface TabStripDrag {
	readonly key: string;
	readonly from: number;
	readonly to: number;
	/** 其他标签让位的距离。 */
	readonly shift: number;
}

/**
 * 拖拽排序：被拖的标签跟着指针走，其他标签滑开让位，松手滑进空位后才提交新顺序。
 * Esc 或窗口失焦时滑回原位。标签元素用 `data-tabkey` 标记。
 *
 * 拖的过程中 DOM 顺序不变，全靠 transform；跟手的位移直接写到元素上，不逐帧重渲。
	const settleRef = useRef<(() => void) | null>(null);
	const suppressClickRef = useRef(false);

	const keySignature = keys.join("\n");
	// biome-ignore lint/correctness/useExhaustiveDependencies: 拖拽途中标签增减，量好的位置作废
	useEffect(() => () => abortRef.current?.(), [keySignature]);

	const onPointerDown = useCallback(
		(event: ReactPointerEvent<HTMLElement>, key: string) => {
			settleRef.current?.();
			if (event.button !== 0 || abortRef.current) return;
			const { clientX: startX, clientY: startY, pointerId } = event;
			let pointerX = startX;
			let startScroll = 0;
			let slots: TabSlot[] = [];
			let from = -1;
			let to = -1;
			let frame: number | null = null;

			const begin = (strip: HTMLElement): boolean => {
				startScroll = strip.scrollLeft;
				slots = Array.from(strip.querySelectorAll<HTMLElement>("[data-tabkey]"), (element) => {
					const box = element.getBoundingClientRect();
					return { key: element.dataset.tabkey ?? "", element, left: box.left, width: box.width };
				});
				from = slots.findIndex((slot) => slot.key === key);
				to = from;
				return from >= 0;
			};
			const follow = (): void => {
				const strip = stripRef.current;
				const dragged = slots[from];
				const first = slots[0];
				const last = slots.at(-1);
				if (!strip || !dragged || !first || !last) return;
				const raw = pointerX - startX + strip.scrollLeft - startScroll;
				const offset = Math.min(
					Math.max(raw, first.left - dragged.left),
					last.left + last.width - dragged.left - dragged.width,
				);
				dragged.element.style.transform = `translateX(${offset}px)`;
				const next = tabDropIndex(slots, from, offset);
				if (next === to) return;
				to = next;
				setDrag({ key, from, to, shift: dragged.width + TAB_GAP });
			};
			/** 停在边缘不动也要继续滚。 */
			const release = (target: number): void => {
				detach();
				const dragged = slots[from];
				const slot = slots[target];
				if (!dragged || !slot) {
					abortRef.current = null;
					return;
				}
				// 松手后浏览器还会补一次 click，不能当成切换标签。
				suppressClickRef.current = true;
				setTimeout(() => {
					suppressClickRef.current = false;
				}, 0);
				setDrag({ key, from, to: target, shift: dragged.width + TAB_GAP });
				const rest = target > from ? slot.left + slot.width - dragged.width : slot.left;
				dragged.element.style.transition = `transform ${SHIFT_MS}ms ease-out`;
				dragged.element.style.transform = `translateX(${rest - dragged.left}px)`;
				const finish = (): void => {
					clearTimeout(timer);
					reset();
					if (target !== from) latest.current.onReorder(moveTabKey(latest.current.keys, key, slot.key));
				};
				const timer = setTimeout(finish, SHIFT_MS);
				settleRef.current = finish;
				abortRef.current = () => {
					clearTimeout(timer);
					reset();
				};
			};
			const onUp = (e: PointerEvent): void => {
				if (e.pointerId === pointerId) release(to);
			};
			const onCancel = (): void => release(from);
			const onEscape = (e: KeyboardEvent): void => {
				if (e.key !== "Escape" || from < 0) return;
				e.preventDefault();
				e.stopPropagation();
				release(from);
			};
			window.addEventListener("pointermove", onMove);
			window.addEventListener("pointerup", onUp);
			window.addEventListener("pointercancel", onCancel);
			window.addEventListener("blur", onCancel);
			window.addEventListener("keydown", onEscape, true);
			abortRef.current = () => {
				detach();
				reset();
			};
		},
		[stripRef],
	);

	return {
		drag,
		onPointerDown,
		/** 刚拖完的那次 click 要忽略。 */
		isClickSuppressed: useCallback(() => suppressClickRef.current, []),
	};
}

/** 某一格在拖拽中要让开多远；被拖的那格自己跟着指针走，这里不管。 */
export function tabShift(drag: TabStripDrag | null, index: number): number {
	if (!drag || index === drag.from) return 0;
	if (index > drag.from && index <= drag.to) return -drag.shift;
	if (index < drag.from && index >= drag.to) return drag.shift;
	return 0;
}
