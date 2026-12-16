import type { CSSProperties, ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";

// SDK 无 DOM 测试环境（node + 无 react-dom）：把 hooks 换成直通实现，
// 直接调用组件函数断言元素树的样式/属性合同。
vi.mock("react", async (importOriginal) => {
	const actual = await importOriginal<typeof import("react")>();
	return {
		...actual,
		useState: (initial: unknown) => [initial, () => undefined],
		useEffect: () => undefined,
	};
});

import {
	PluginPreviewToolbar,
	PluginPreviewToolbarButton,
	PluginPreviewToolbarLabel,
	PluginPreviewToolbarSeparator,
} from "../src/preview-toolbar.js";

/**
 * 预览浮动工具栏是 office/data/media/svg 与官方 model3d-viewer 的共享外观：
 * 毛玻璃胶囊、宿主主题变量、active 主色底。样式内联（不依赖插件 Tailwind
 * 扫描范围），这里钉住关键样式与无障碍属性，防止各插件再漂移。
 */
type ElementProps = {
	role?: string;
	"aria-label"?: string;
	"aria-pressed"?: boolean;
	"data-active"?: boolean;
	disabled?: boolean;
	style: CSSProperties;
	children?: unknown;
};

function propsOf(element: ReactElement): ElementProps {
	return element.props as ElementProps;
}

describe("plugin-sdk PluginPreviewToolbar", () => {
	it("默认贴底居中毛玻璃胶囊，top 时贴顶", () => {
		const bottom = propsOf(PluginPreviewToolbar({ ariaLabel: "预览工具栏", children: "x" }));
		expect(bottom.role).toBe("toolbar");
		expect(bottom["aria-label"]).toBe("预览工具栏");
		expect(bottom.style.position).toBe("absolute");
		expect(bottom.style.bottom).toBe(12);
		expect(bottom.style.top).toBeUndefined();
		expect(bottom.style.left).toBe("50%");
		expect(bottom.style.borderRadius).toBe(999);
		expect(bottom.style.backdropFilter).toBe("blur(14px) saturate(1.4)");
		expect(String(bottom.style.background)).toContain("var(--background");
		expect(bottom.style.maxWidth).toBe("calc(100% - 24px)");

		const top = propsOf(PluginPreviewToolbar({ position: "top", children: "x" }));
		expect(top.style.top).toBe(12);
		expect(top.style.bottom).toBeUndefined();
	});

	it("按钮 active 主色底并带 aria-pressed，disabled 半透明", () => {
		const active = propsOf(PluginPreviewToolbarButton({ label: "线框", active: true }));
		expect(active["aria-pressed"]).toBe(true);
		expect(active["data-active"]).toBe(true);
		expect(String(active.style.background)).toContain("var(--primary");
		expect(active.style.color).toContain("var(--primary-foreground");

		const disabled = propsOf(PluginPreviewToolbarButton({ label: "截图", disabled: true }));
		expect(disabled.disabled).toBe(true);
		expect(disabled.style.opacity).toBe(0.38);
		expect(disabled["aria-pressed"]).toBeUndefined();

		const plain = propsOf(PluginPreviewToolbarButton({ label: "重置视角", title: "重置视角" }));
		expect(plain["aria-label"]).toBe("重置视角");
		expect(plain.style.background).toBe("transparent");
	});

	it("分隔线与读数标签样式稳定，children 优先于 label", () => {
		const separator = propsOf(PluginPreviewToolbarSeparator());
		expect(separator.style.width).toBe(1);
		expect(separator.style.height).toBe(18);

		const label = propsOf(PluginPreviewToolbarLabel({ children: "100%" }));
		expect(label.children).toBe("100%");
		expect(label.style.fontVariantNumeric).toBe("tabular-nums");

		const button = propsOf(PluginPreviewToolbarButton({ label: "ignored", children: "+" }));
		expect(button.children).toBe("+");
	});
});
