import { withBasePath } from "@/lib/base-path";
import { cn } from "@/lib/cn";
import type { ComponentProps, ReactNode } from "react";

export function MediaFrame({
	portrait,
	className,
	children,
	...props
}: ComponentProps<"figure"> & { portrait?: boolean }) {
	return (
		<figure
			className={cn(
				"docs-media-frame my-8 overflow-hidden rounded-[10px] border border-fd-border bg-centfox-binding [&_img]:m-0 [&_img]:block [&_img]:h-auto [&_img]:w-full [&_figcaption]:m-0 [&_figcaption]:border-t [&_figcaption]:border-centfox-binding-border [&_figcaption]:px-4 [&_figcaption]:py-3.5 [&_figcaption]:text-[0.72rem] [&_figcaption]:leading-[1.55] [&_figcaption]:text-centfox-binding-muted",
				portrait && "max-w-[34rem]",
				className,
			)}
			{...props}
		>
			{children}
		</figure>
	);
}

/**
 * 单主题配图。文档内容里禁止裸 `<img src="/images/...">`：静态导出挂
 * /docs 子路径时裸 img 不会被 Next 加 basePath，图片会 404（蜂巢页踩过）。
 * 内容配图一律用 DocsImage（单图）或 ThemeImage（双主题）。
 */
export function DocsImage({ src, alt, ...props }: ComponentProps<"img">) {
	const resolvedSrc = typeof src === "string" ? withBasePath(src) : src;
	// eslint-disable-next-line @next/next/no-img-element
	return <img src={resolvedSrc} alt={alt} {...props} />;
}

/**
 * 双主题配图：浅色模式用 `src`，深色模式用同名加 `-dark` 后缀的图。
 * 两张都进 DOM，靠 Tailwind `dark:` 变体按文档站的 `.dark` 类切换显隐。
 * 图不大，用叠放换实现简单可靠；`darkSrc` 可显式指定不规则命名。
 */
export function ThemeImage({
	src,
	darkSrc,
	alt,
	...props
}: ComponentProps<"img"> & { darkSrc?: string }) {
	const resolvedSrc = typeof src === "string" ? withBasePath(src) : src;
	const dark =
		darkSrc !== undefined
			? withBasePath(darkSrc)
			: typeof resolvedSrc === "string"
				? resolvedSrc.replace(/\.(webp|png|jpg|jpeg)$/i, "-dark.$1")
				: undefined;
	if (!dark || !resolvedSrc) {
		// eslint-disable-next-line @next/next/no-img-element
		return <img src={resolvedSrc} alt={alt} {...props} />;
	}
	return (
		<span className="block">
			{/* 用内联 style 控制显隐：MediaFrame 的 [&_img]:block 会压过 Tailwind 的 hidden 类 */}
			{/* eslint-disable-next-line @next/next/no-img-element */}
			<img src={resolvedSrc} alt={alt} style={{ display: "block" }} className="centfox-theme-light" {...props} />
			{/* eslint-disable-next-line @next/next/no-img-element */}
			<img src={dark} alt={alt} style={{ display: "none" }} className="centfox-theme-dark" {...props} />
		</span>
	);
}

export function ConceptMap({ className, children, ...props }: ComponentProps<"div">) {
	return (
		<div
			className={cn(
				"relative my-6 grid grid-cols-1 border-t border-s border-fd-border before:absolute before:-top-px before:left-0 before:h-0.5 before:w-full before:bg-centfox-coral md:grid-cols-2 lg:grid-cols-5 lg:before:w-1/5 [&>div]:grid [&>div]:min-h-[11.5rem] [&>div]:content-start [&>div]:border-e [&>div]:border-b [&>div]:border-fd-border [&>div]:p-5 [&>div:first-child]:bg-centfox-coral/[0.07] [&_span]:font-mono [&_span]:text-[0.64rem] [&_span]:tracking-[0.08em] [&_span]:text-centfox-coral [&_strong]:mt-8 [&_strong]:font-display [&_strong]:text-[1.02rem] [&_strong]:font-semibold [&_small]:mt-2.5 [&_small]:text-[0.72rem] [&_small]:leading-[1.55] [&_small]:text-fd-muted-foreground",
				className,
			)}
			{...props}
		>
			{children}
		</div>
	);
}

export function EvidenceGrid({ className, children, ...props }: ComponentProps<"div">) {
	return (
		<div
			className={cn(
				"relative my-6 grid grid-cols-1 border-t border-s border-fd-border before:absolute before:-top-px before:left-0 before:h-0.5 before:w-full before:bg-centfox-coral md:grid-cols-2 lg:grid-cols-4 lg:before:w-1/4 [&>div]:grid [&>div]:min-h-[10.5rem] [&>div]:border-e [&>div]:border-b [&>div]:border-fd-border [&>div]:p-5 [&>div:first-child]:bg-centfox-coral/[0.07] [&_span]:font-mono [&_span]:text-[0.64rem] [&_span]:tracking-[0.08em] [&_span]:text-centfox-coral [&_strong]:mt-8 [&_strong]:font-display [&_strong]:text-[1.02rem] [&_strong]:font-semibold [&_p]:mt-2.5 [&_p]:text-[0.74rem] [&_p]:leading-[1.55] [&_p]:text-fd-muted-foreground",
				className,
			)}
			{...props}
		>
			{children}
		</div>
	);
}

export function Relationship({ className, children, ...props }: ComponentProps<"div">) {
	return (
		<div className={cn("my-6 grid gap-4 [&_span]:text-[0.72rem] [&_span]:text-fd-muted-foreground", className)} {...props}>
			{children}
		</div>
	);
}

export function RelationshipRoot({ children }: { children: ReactNode }) {
	return <div className="grid gap-1.5 rounded-lg border border-fd-border bg-fd-card p-4">{children}</div>;
}

export function RelationshipChildren({ children }: { children: ReactNode }) {
	return (
		<div className="grid grid-cols-1 gap-4 md:grid-cols-3 [&>div]:grid [&>div]:gap-1.5 [&>div]:rounded-lg [&>div]:border [&>div]:border-fd-border [&>div]:p-4">
			{children}
		</div>
	);
}

export function BatchFlow({ className, children, ...props }: ComponentProps<"div">) {
	return (
		<div
			className={cn(
				"my-6 grid gap-4 rounded-lg border border-fd-border bg-fd-card p-[1.2rem] [&>div:first-child]:flex [&>div:first-child]:justify-between [&>div:first-child]:gap-4 [&>div:first-child]:text-[0.78rem]",
				className,
			)}
			{...props}
		>
			{children}
		</div>
	);
}

export function BatchTasks({ children }: { children: ReactNode }) {
	return (
		<div className="grid grid-cols-1 gap-2.5 md:grid-cols-5 [&>span]:rounded-md [&>span]:border [&>span]:border-t-[3px] [&>span]:border-fd-border [&>span]:p-[0.8rem] [&>span]:text-[0.72rem] [&_small]:text-fd-muted-foreground">
			{children}
		</div>
	);
}

export function Lifecycle({ className, children, ...props }: ComponentProps<"div">) {
	return (
		<div
			className={cn(
				"my-6 flex flex-col items-stretch gap-2.5 md:flex-row [&>span]:grid [&>span]:min-w-0 [&>span]:place-items-center [&>span]:rounded-lg [&>span]:border [&>span]:border-fd-border [&>span]:bg-fd-card [&>span]:p-[0.9rem] [&>span]:text-center [&>span]:text-[0.72rem] [&>b]:self-center [&>b]:font-normal max-md:[&>b]:rotate-90",
				className,
			)}
			{...props}
		>
			{children}
		</div>
	);
}

export function DataFlow({ className, children, ...props }: ComponentProps<"div">) {
	return (
		<div
			className={cn(
				"my-6 flex flex-col items-stretch gap-2.5 md:flex-row [&>div]:grid [&>div]:min-w-0 [&>div]:flex-1 [&>div]:gap-1.5 [&>div]:place-items-center [&>div]:rounded-lg [&>div]:border [&>div]:border-fd-border [&>div]:bg-fd-card [&>div]:p-[0.9rem] [&>div]:text-center [&>div]:text-[0.72rem] [&_span]:text-[0.68rem] [&_span]:text-fd-muted-foreground [&>b]:self-center [&>b]:font-normal max-md:[&>b]:rotate-90",
				className,
			)}
			{...props}
		>
			{children}
		</div>
	);
}
