"use client";

import { pickActiveHeading, readingProgress } from "@/lib/motion";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

/**
 * docs 五项轻动效（借 winc.si 的联动语言，克制版）：
 * 1. 侧栏激活指示条滑动 + 右侧 TOC scrollspy 高亮与指示条；
 * 2. 顶部阅读进度条；
 * 3. 正文块进入视口一次性轻入场（JS 才加初始态，无 JS 不隐藏）；
 * 4. 代码块联动（hover 描边/行高亮/复制成功态，样式在 global.css）；
 * 5. 锚点跳转后目标标题短暂高亮。
 * 全部尊重 prefers-reduced-motion：直接呈现终态，不加任何初始隐藏。
 */
export function DocsMotion() {
	const pathname = usePathname();

	useEffect(() => {
		const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		const cleanups: Array<() => void> = [];
		const on = <K extends keyof WindowEventMap>(
			type: K,
			handler: (event: WindowEventMap[K]) => void,
			options?: AddEventListenerOptions,
		) => {
			window.addEventListener(type, handler, options);
			cleanups.push(() => window.removeEventListener(type, handler, options));
		};

		document.body.dataset.docsMotion = "true";
		cleanups.push(() => {
			delete document.body.dataset.docsMotion;
		});

		// ---- 2. 阅读进度条 ----
		const progress = document.createElement("div");
		progress.className = "docs-reading-progress";
		progress.setAttribute("aria-hidden", "true");
		document.body.append(progress);
		cleanups.push(() => progress.remove());

		// ---- 1. 指示条（侧栏 + TOC 共用逻辑）----
		const makeIndicator = (host: HTMLElement | null) => {
			if (!host) return null;
			const el = document.createElement("div");
			el.className = "docs-nav-indicator";
			el.setAttribute("aria-hidden", "true");
			host.append(el);
			cleanups.push(() => el.remove());
			return el;
		};
		const sidebar = document.getElementById("nd-sidebar");
		const toc = document.getElementById("nd-toc");
		const sidebarIndicator = makeIndicator(sidebar);
		const tocIndicator = makeIndicator(toc);

		const placeIndicator = (
			indicator: HTMLElement | null,
			host: HTMLElement | null,
			target: HTMLElement | null,
		) => {
			if (!indicator || !host || !target) {
				if (indicator) indicator.style.opacity = "0";
				return;
			}
			const hostRect = host.getBoundingClientRect();
			const rect = target.getBoundingClientRect();
			indicator.style.opacity = "1";
			indicator.style.height = `${rect.height}px`;
			indicator.style.transform = `translateY(${rect.top - hostRect.top}px)`;
		};

		// ---- scrollspy：正文标题 -> TOC 链接 ----
		const headings = Array.from(
			document.querySelectorAll<HTMLElement>("#nd-page .docs-article-body :is(h2, h3)[id]"),
		);
		const tocLinks = new Map<string, HTMLElement>();
		toc?.querySelectorAll<HTMLAnchorElement>('a[href^="#"]').forEach((link) => {
			tocLinks.set(decodeURIComponent(link.hash.slice(1)), link);
		});
		let activeHeadingId: string | null = null;

		const updateScrollspy = () => {
			if (headings.length === 0) return;
			const probe = window.scrollY + window.innerHeight * 0.25;
			const offsets = headings.map((h) => h.getBoundingClientRect().top + window.scrollY);
			const index = pickActiveHeading(offsets, probe);
			const nextId = index >= 0 ? headings[index].id : null;
			if (nextId !== activeHeadingId) {
				if (activeHeadingId) delete tocLinks.get(activeHeadingId)?.dataset.centfoxActive;
				activeHeadingId = nextId;
				if (activeHeadingId && tocLinks.get(activeHeadingId)) {
					tocLinks.get(activeHeadingId)!.dataset.centfoxActive = "true";
				}
			}
			placeIndicator(tocIndicator, toc, activeHeadingId ? (tocLinks.get(activeHeadingId) ?? null) : null);
		};

		const updateSidebar = () => {
			const active = sidebar?.querySelector<HTMLElement>('a[data-active="true"]') ?? null;
			placeIndicator(sidebarIndicator, sidebar, active);
		};

		let raf = 0;
		const schedule = () => {
			if (raf) return;
			raf = requestAnimationFrame(() => {
				raf = 0;
				progress.style.transform = `scaleX(${readingProgress(window.scrollY, document.documentElement.scrollHeight, window.innerHeight)})`;
				updateScrollspy();
				updateSidebar();
			});
		};
		cleanups.push(() => cancelAnimationFrame(raf));
		on("scroll", schedule, { passive: true, capture: true });
		on("resize", schedule);
		schedule();
		// 侧栏折叠/展开、字体加载都会改变激活项位置，观察 DOM 变化后重定位。
		if (sidebar) {
			const observer = new MutationObserver(schedule);
			observer.observe(sidebar, { attributes: true, subtree: true, attributeFilter: ["data-active", "data-collapsed"] });
			cleanups.push(() => observer.disconnect());
		}

		// ---- 3. 轻入场 ----
		if (!reduced && "IntersectionObserver" in window) {
			const blocks = Array.from(
				document.querySelectorAll<HTMLElement>(
					"#nd-page .docs-article-body > :is(h2, h3, p, ul, ol, blockquote, table, figure)",
				),
			);
			const io = new IntersectionObserver(
				(entries) => {
					for (const entry of entries) {
						if (entry.isIntersecting) {
							entry.target.classList.add("docs-reveal-in");
							io.unobserve(entry.target);
						}
					}
				},
				{ threshold: 0.08, rootMargin: "0px 0px -4% 0px" },
			);
			for (const block of blocks) {
				block.classList.add("docs-reveal");
				io.observe(block);
			}
			cleanups.push(() => {
				io.disconnect();
				for (const block of blocks) block.classList.remove("docs-reveal", "docs-reveal-in");
			});
		}

		// ---- 5. 锚点高亮 ----
		const flash = (id: string) => {
			if (!id) return;
			const target = document.getElementById(id);
			if (!target) return;
			target.classList.remove("docs-anchor-flash");
			// 强制回流，让重复点击同一锚点也能重播。
			void target.offsetWidth;
			target.classList.add("docs-anchor-flash");
			window.setTimeout(() => target.classList.remove("docs-anchor-flash"), 1600);
		};
		const onHash = () => flash(decodeURIComponent(window.location.hash.slice(1)));
		on("hashchange", onHash);
		if (window.location.hash) window.setTimeout(onHash, 350);

		// ---- 4. 代码复制成功态（fumadocs 复制按钮点击后短暂标记）----
		const onClick = (event: MouseEvent) => {
			const button = (event.target as HTMLElement).closest<HTMLElement>(
				".docs-article-body figure button, .docs-article-body pre button",
			);
			if (!button) return;
			button.dataset.copied = "true";
			window.setTimeout(() => delete button.dataset.copied, 1400);
		};
		document.addEventListener("click", onClick);
		cleanups.push(() => document.removeEventListener("click", onClick));

		return () => {
			for (const cleanup of cleanups.reverse()) cleanup();
		};
	}, [pathname]);

	return null;
}
