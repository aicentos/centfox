import {
	createElement,
	type CSSProperties,
	type ReactElement,
	type ReactNode,
	useEffect,
	useState,
} from "react";

// ─── 文件预览浮动工具栏（共享毛玻璃胶囊）───
//
// 预览类插件（office/data/media/svg 与官方 model3d-viewer）共用同一套
// 浮动工具栏：居中胶囊、半透明毛玻璃、宿主主题变量驱动，明暗主题自动跟随。
// 样式全部内联，不依赖插件自己的 Tailwind 扫描范围或额外 CSS 导入，
// 外置插件 import 即可用。父容器需 position: relative（或其它定位上下文）。

export interface PluginPreviewToolbarProps {
	children?: ReactNode;
	/** 浮动位置：默认贴底（office/media 习惯），`top` 为 model3d-viewer 的顶部胶囊。 */
	position?: "top" | "bottom";
	ariaLabel?: string;
	className?: string;
	style?: CSSProperties;
}

export interface PluginPreviewToolbarButtonProps {
	/** 文字标签；与 icon 可同时给。children 存在时优先渲染 children。 */
	label?: string;
	/** 图标节点（如 iconify span 或内联 SVG），尺寸由调用方控制，建议 15px。 */
	icon?: ReactNode;
	children?: ReactNode;
	title?: string;
	ariaLabel?: string;
	/** 选中态：主色底（与 model3d-viewer 的 data-active 一致）。 */
	active?: boolean;
	disabled?: boolean;
	onClick?: () => void;
	className?: string;
	style?: CSSProperties;
}

export interface PluginPreviewToolbarLabelProps {
	children?: ReactNode;
	className?: string;
	style?: CSSProperties;
}

const GLASS_STYLE: CSSProperties = {
	background: "color-mix(in oklab, var(--background, #fff) 72%, transparent)",
	border: "1px solid color-mix(in oklab, var(--foreground, #18181b) 10%, transparent)",
	boxShadow: "0 8px 28px rgb(0 0 0 / 0.10), inset 0 1px 0 rgb(255 255 255 / 0.35)",
	backdropFilter: "blur(14px) saturate(1.4)",
	WebkitBackdropFilter: "blur(14px) saturate(1.4)",
};

/**
 * 浮动毛玻璃工具栏容器。放在预览舞台（position: relative 的容器）内，
 * 水平居中贴顶/贴底，内容超宽时横向滚动（隐藏滚动条）。
 */
export function PluginPreviewToolbar(props: PluginPreviewToolbarProps): ReactElement {
	const position = props.position ?? "bottom";
	const [entered, setEntered] = useState(false);
	useEffect(() => {
		// SDK 编译不含 DOM lib，经 globalThis 取宿主的帧调度。
		const host = globalThis as {
			requestAnimationFrame?: (callback: () => void) => number;
			cancelAnimationFrame?: (handle: number) => void;
		};
		const frame = host.requestAnimationFrame?.(() => setEntered(true));
		if (frame === undefined) setEntered(true);
		return () => {
			if (frame !== undefined) host.cancelAnimationFrame?.(frame);
		};
	}, []);
	return createElement(
		"div",
		{
			role: "toolbar",
			"aria-label": props.ariaLabel,
			className: props.className,
			style: {
				...GLASS_STYLE,
				position: "absolute",
				[position]: 12,
				left: "50%",
				transform: entered ? "translateX(-50%)" : `translate(-50%, ${position === "top" ? -4 : 4}px)`,
				opacity: entered ? 1 : 0,
				transition: "opacity 0.35s ease, transform 0.35s ease",
				zIndex: 10,
				display: "flex",
				alignItems: "center",
				gap: 2,
				padding: 4,
				borderRadius: 999,
				maxWidth: "calc(100% - 24px)",
				overflowX: "auto",
				scrollbarWidth: "none",
				color: "var(--foreground, #18181b)",
				...props.style,
			} satisfies CSSProperties,
		},
		props.children,
	);
}

/** 工具栏按钮：胶囊形，hover 浅底、active 主色底、disabled 半透明。 */
export function PluginPreviewToolbarButton(props: PluginPreviewToolbarButtonProps): ReactElement {
	const [hovered, setHovered] = useState(false);
	const [pressed, setPressed] = useState(false);
	const [focusVisible, setFocusVisible] = useState(false);
	const active = props.active === true;
	const disabled = props.disabled === true;
	return createElement(
		"button",
		{
			type: "button",
			title: props.title,
			"aria-label": props.ariaLabel ?? props.title,
			"aria-pressed": props.active === undefined ? undefined : active,
			"data-active": active || undefined,
			disabled,
			onClick: props.onClick,
			onMouseEnter: () => setHovered(true),
			onMouseLeave: () => {
				setHovered(false);
				setPressed(false);
			},
			onMouseDown: () => setPressed(true),
			onMouseUp: () => setPressed(false),
			onFocus: (event: { currentTarget: { matches?: (selector: string) => boolean } }) =>
				setFocusVisible(event.currentTarget.matches?.(":focus-visible") ?? false),
			onBlur: () => setFocusVisible(false),
			className: props.className,
			style: {
				display: "inline-flex",
				alignItems: "center",
				justifyContent: "center",
				gap: 6,
				padding: "6px 11px",
				border: 0,
				borderRadius: 999,
				background: active
					? "var(--primary, #f97316)"
					: hovered && !disabled
						? "color-mix(in oklab, var(--foreground, #18181b) 8%, transparent)"
						: "transparent",
				color: active
					? "var(--primary-foreground, #fff)"
					: hovered && !disabled
						? "var(--foreground, #18181b)"
						: "color-mix(in oklab, var(--foreground, #18181b) 78%, transparent)",
				boxShadow: active
					? "0 2px 10px color-mix(in oklab, var(--primary, #f97316) 45%, transparent)"
					: focusVisible
						? "0 0 0 2px color-mix(in oklab, var(--primary, #f97316) 55%, transparent)"
						: undefined,
				fontSize: 12,
				lineHeight: 1,
				fontVariantNumeric: "tabular-nums",
				whiteSpace: "nowrap",
				cursor: disabled ? "default" : "pointer",
				opacity: disabled ? 0.38 : 1,
				transform: pressed && !disabled ? "scale(0.96)" : undefined,
				transition: "background 0.15s ease, color 0.15s ease, transform 0.1s ease",
				...props.style,
			} satisfies CSSProperties,
		},
		props.children ??
			[
				props.icon
					? createElement(
							"span",
							{
								key: "icon",
								"aria-hidden": true,
								style: { display: "inline-flex", flex: "none" } satisfies CSSProperties,
							},
							props.icon,
						)
					: null,
				props.label ?? null,
			],
	);
}

/** 工具栏分组分隔线。 */
export function PluginPreviewToolbarSeparator(): ReactElement {
	return createElement("span", {
		"aria-hidden": true,
		style: {
			width: 1,
			height: 18,
			margin: "0 3px",
			flex: "none",
			background: "color-mix(in oklab, var(--foreground, #18181b) 14%, transparent)",
		} satisfies CSSProperties,
	});
}

/** 工具栏内的只读读数（如缩放百分比、页码），等宽数字、弱化颜色。 */
export function PluginPreviewToolbarLabel(props: PluginPreviewToolbarLabelProps): ReactElement {
	return createElement(
		"span",
		{
			className: props.className,
			style: {
				display: "inline-flex",
				alignItems: "center",
				padding: "6px 8px",
				fontSize: 12,
				lineHeight: 1,
				fontVariantNumeric: "tabular-nums",
				whiteSpace: "nowrap",
				color: "color-mix(in oklab, var(--foreground, #18181b) 62%, transparent)",
				...props.style,
			} satisfies CSSProperties,
		},
		props.children,
	);
}
