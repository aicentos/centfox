import { lazy, Suspense } from "react";

interface LazyMarkdownProps {
	readonly content: string;
	readonly className?: string;
}

/**
 * 分包加载失败（如页面打开期间发了新版、旧 chunk 已下线）时降级为
 * 纯文本，内容仍可读，不让整页崩掉；刷新后会拿到新 chunk。
 */
function PlainMarkdown({ content, className }: LazyMarkdownProps) {
	return <pre className={className ? `${className} md-plain` : "md-plain"}>{content}</pre>;
}

const MarkdownView = lazy(() =>
	import("./MarkdownChunk").catch(() => ({ default: PlainMarkdown })),
);

/**
 * 预加载 Markdown 分包（JS + CSS）。连接上线、选中会话时调用，与
 * SessionView 分包并行下载，避免「会话视图到了才开始拉 Markdown」
 * 的双层 Suspense 瀑布。重复调用由模块缓存去重，失败静默——真正
 * 渲染时 lazy 会再试一次，再失败走 PlainMarkdown 降级。
 */
export function preloadMarkdown(): void {
	void import("./MarkdownChunk").catch(() => undefined);
}

/**
 * 懒加载版 MarkdownView。分包未到时 fallback 显示纯文本 pre：流式
 * 输出期间内容照常增长可读，不闪空白；分包到达后原地换成渲染结果。
 */
export function LazyMarkdown({ content, className }: LazyMarkdownProps) {
	return (
		<Suspense fallback={<PlainMarkdown content={content} className={className} />}>
			<MarkdownView content={content} className={className} />
		</Suspense>
	);
}
