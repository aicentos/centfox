import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

/**
 * 双主题合同：binding 是双主题都保持深色的面，面上的颜色必须走 binding-* token；
 * Plate 里的代码必须始终用 shiki 深色 token，否则浅色模式下深字压深底看不见。
 */
describe("docs theme tokens", () => {
	const css = read("app/global.css");

	it("defines binding tokens in both light and dark scopes", () => {
		for (const token of [
			"--centfox-binding:",
			"--centfox-binding-fg:",
			"--centfox-binding-muted:",
			"--centfox-binding-accent:",
			"--centfox-binding-border:",
		]) {
			expect(css.split(token).length - 1, token).toBeGreaterThanOrEqual(2);
		}
	});

	it("forces shiki dark tokens inside Plate", () => {
		expect(css).toContain(".docs-plate .shiki code span");
		expect(css).toContain("color: var(--shiki-dark)");
	});

	it("reclaims warm sidebar vars from neutral.css dark override", () => {
		expect(css).toContain(".dark #nd-sidebar");
	});

	it("keeps fumadocs overrides unlayered so they win the cascade", () => {
		// fumadocs 的 .dark 变量/.shiki span 无 layer，utilities/prose 又在
		// components layer 之后；覆盖规则放进 @layer 会静默失效。
		expect(css).not.toContain("@layer components");
		const base = css.slice(css.indexOf("@layer base"), css.indexOf("@keyframes"));
		expect(base).not.toContain("--color-fd-background:");
		expect(base).not.toContain(".dark #nd-sidebar");
		expect(css.indexOf(".dark {")).toBeGreaterThan(css.indexOf(".dark .centfox-theme-dark"));
	});

	it("defines fumadocs semantic colors per theme", () => {
		for (const token of ["--color-fd-info:", "--color-fd-warning:", "--color-fd-error:", "--color-fd-diff-add:"]) {
			expect(css.split(token).length - 1, token).toBeGreaterThanOrEqual(2);
		}
	});

	it("keeps Plate/MediaFrame on binding tokens, no hardcoded slab colors", () => {
		const reading = read("components/reading.tsx");
		const figures = read("components/figures.tsx");
		expect(reading).toContain("docs-plate");
		expect(reading).toContain("text-centfox-binding-accent");
		expect(reading).not.toContain("border-white/12");
		expect(figures).toContain("docs-media-frame");
		expect(figures).toContain("text-centfox-binding-muted");
		expect(figures).not.toContain("#b7b9c2");
		expect(figures).not.toContain("border-white/12");
	});
});
