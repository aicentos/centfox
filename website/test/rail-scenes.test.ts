// @vitest-environment jsdom
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { renderPage } from "./render";

/**
 * 生态底部三段能力：三栏等宽，每栏底部一件自己会动的小场景。
 * 这里钉住两件事——三块场景都在静态标记里（不靠 JS 才出现），
 * 以及演示卡片的作用域墨水跟随主题（深色黑底白字、浅色浅底深字，
 * 任一套缺失都会让对应主题下这些字直接消失）。
 */
/** jsdom 环境下 import.meta.url 不是文件 URL，按 cwd 找样式表（仓库根或 website 目录启动都能跑）。 */
function readCss(): string {
	// 生态专属样式已拆到 home-ecosystem.css，与全局表拼起来才是完整覆盖面
	for (const base of ["src", "website/src"]) {
		const global = join(process.cwd(), base, "style.css");
		if (existsSync(global)) {
			const eco = join(process.cwd(), base, "pages/home-ecosystem.css");
			return [global, eco].map((path) => readFileSync(path, "utf8")).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
		}
	}
	throw new Error(`找不到 style.css（cwd: ${process.cwd()}）`);
}

const css = readCss();

/** 取命中某个选择器的全部声明，含 @media 里的同名规则。 */
function declarations(selector: string): string {
	return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
		.filter(([, head]) => head.split(",").some((part) => part.trim() === selector))
		.map(([, , body]) => body.replace(/\s+/g, " ").trim())
		.join(" ");
}

const home = renderPage("home");

describe("生态底部的三段能力", () => {
	it("三栏各带一件场景，静态标记里就能看到", () => {
		expect([...home.matchAll(/class="rail-panel"/g)]).toHaveLength(3);
		expect([...home.matchAll(/class="rail-scene"/g)]).toHaveLength(3);
		// 三个场景分别是：技能定义、插件安装、工具连线
		for (const hook of ['class="rail-install"', 'class="rail-graph"', "SKILL.md"]) {
			expect(home).toContain(hook);
		}
	});

	it("安装按钮的两种状态都在，装完不只是换个颜色", () => {
		expect([...home.matchAll(/class="rail-install__fill"/g)]).toHaveLength(3);
		expect([...home.matchAll(/class="rail-install__done"/g)]).toHaveLength(3);
		expect([...home.matchAll(/已安装/g)]).toHaveLength(3);
	});

	it("三块场景都有动画，并在减少动态时停下", () => {
		for (const keyframe of ["rail-line-cycle", "rail-install-fill", "rail-flow"]) {
			expect(css).toContain(`@keyframes ${keyframe}`);
		}
		// 减少动态的用户应该看到「已经装好」的静止状态，而不是空白按钮；
		// 连接图的动效按图层分别关：连线头与中心徽标的脉动都要停。
		for (const hook of [".rail-graph__spark", ".rail-graph__hub"]) {
			expect(css).toMatch(
				new RegExp(`@media \\(prefers-reduced-motion: reduce\\) \\{[\\s\\S]{0,1200}?\\${hook}`),
			);
		}
	});

	it("演示卡片的作用域墨水跟随主题", () => {
		for (const selector of [".appwin", ".chat", ".kb-panels", ".eco-rail"]) {
			// 深色主题：黑底白字
			expect(declarations(selector)).toContain("--fg-strong: #ffffff");
			// 浅色主题：同一批容器换浅底深字
			expect(declarations(`[data-theme="light"] ${selector}`)).toContain("--fg-strong: #15171d");
		}
		// --mock-* 在 :root 上已经算成具体值，不跟着重新声明就是描边与底色同色
		expect(declarations(".appwin")).toContain("--mock-edge:");
		expect(declarations('[data-theme="light"] .appwin')).toContain("--mock-edge:");
	});
});
