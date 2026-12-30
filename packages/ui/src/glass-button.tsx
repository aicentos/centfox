import * as React from "react";
import { type GlassSurfaceVariant, glassSurfaceClass } from "./glass-surface";
import { cn } from "./utils";

export type GlassButtonVariant = GlassSurfaceVariant;

export interface GlassButtonProps extends React.ComponentProps<"button"> {
	/** 图标节点，建议 16px。 */
	icon?: React.ReactNode;
	/** 文字右侧的附加图标，例如表示会展开菜单的下箭头。 */
	trailing?: React.ReactNode;
	/**
	 * 外观，与 `ButtonGroup` 同一个约定：
	 * - `glass`（默认）：深色是玻璃，浅色只留半透明底。
	 * - `flat`：深浅色都只留半透明底。
	 * - `ghost`：平时没有底，悬停 / 选中才有。
	 * 组件不判断平台：桌面端在 Windows / Linux 上把 `glass` 按 `flat` 画，见应用的 `styles.css`。
	 */
	variant?: GlassButtonVariant;
	/** 背景模糊，只对 `glass` 生效，默认开；贴在纯色背景上可关，省一层合成。 */
	blur?: boolean;
	/** 选中态（如对应页面已打开）：底色加深，并设 `aria-pressed`。 */
	active?: boolean;
}

/**
 * `GlassButton` 平时的底，不含悬停与选中。给没法直接用 `GlassButton` 的控件（如一格里有两个按钮的标签）画成同一块材质；
 * 用的地方同时要写 `data-slot="glass-button"` 与 `data-variant`，应用按它们在 Windows / Linux 上改画扁平。
 * 放在会裁剪内容的容器里时传 `elevated: false` 去掉外投影。
 */
export function glassButtonSurfaceClass({
	variant = "glass",
	blur = true,
	elevated = true,
}: {
	readonly variant?: GlassButtonVariant;
	readonly blur?: boolean;
	readonly elevated?: boolean;
} = {}): string {
	return cn(
		glassSurfaceClass(variant, blur, elevated),
		// 浅色比按钮组深一档：它常贴在灰色侧边栏上，用按钮组的 6% 几乎看不出形状。
		variant !== "ghost" && "bg-foreground/[0.11]",
	);
}

/**
				"hover:bg-foreground/[0.15] dark:hover:bg-white/[0.13]",
				"data-[active]:bg-foreground/[0.18] dark:data-[active]:bg-white/[0.16]",
				"data-[state=open]:bg-foreground/[0.18] dark:data-[state=open]:bg-white/[0.16]",
				hasLabel ? "px-3" : "w-7",
				className,
			)}
		>
			{icon}
			{hasLabel ? <span className="min-w-0 truncate">{children}</span> : null}
			{trailing}
		</button>
	);
});
