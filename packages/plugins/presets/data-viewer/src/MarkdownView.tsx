import type { JSX, ReactNode } from "react";
import { lazy, Suspense } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

/**
 * Markdown rendering for notebook markdown cells, markdown outputs and
 * .md files. Loaded as its own chunk (react-markdown + remark-gfm are only
 * fetched when markdown is actually shown). Raw HTML in the source is not
 * rendered (no rehype-raw), links are limited to safe schemes and remote
 * images are never fetched — previews of local files must not phone home.
 */
const MermaidDiagram = lazy(() =>
	import("./MermaidView").then((module) => ({ default: module.MermaidDiagram })),
);

function isSafeHref(href: string | undefined): href is string {
	return typeof href === "string" && /^(https?:|mailto:|#)/i.test(href);
}

function codeText(children: ReactNode): string {
	if (typeof children === "string") return children;
	if (Array.isArray(children)) return children.map(codeText).join("");
	return "";
}

export function MarkdownView({ text }: { text: string }): JSX.Element {
	return (
		<div className="text-[13px] leading-[1.65] break-words text-[var(--foreground)] [&_a]:text-[var(--primary)] [&_a]:underline [&_blockquote]:border-l-[3px] [&_blockquote]:border-[var(--border)] [&_blockquote]:pl-[12px] [&_blockquote]:text-[var(--muted-foreground)] [&_code]:rounded-[4px] [&_code]:bg-[var(--muted)] [&_code]:px-[4px] [&_code]:py-[1px] [&_code]:text-[12px] [&_h1]:mt-[14px] [&_h1]:mb-[8px] [&_h1]:text-[20px] [&_h1]:font-bold [&_h2]:mt-[14px] [&_h2]:mb-[6px] [&_h2]:text-[17px] [&_h2]:font-bold [&_h3]:mt-[12px] [&_h3]:mb-[5px] [&_h3]:text-[15px] [&_h3]:font-semibold [&_h4]:mt-[10px] [&_h4]:font-semibold [&_hr]:my-[14px] [&_hr]:border-[var(--border)] [&_li]:my-[2px] [&_ol]:list-decimal [&_ol]:pl-[22px] [&_p]:my-[6px] [&_pre]:my-[8px] [&_pre]:overflow-x-auto [&_pre]:rounded-[8px] [&_pre]:bg-[var(--card)] [&_pre]:p-[10px] [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_table]:my-[8px] [&_table]:border-collapse [&_table]:text-[12px] [&_td]:border [&_td]:border-[var(--border)] [&_td]:px-[8px] [&_td]:py-[4px] [&_th]:border [&_th]:border-[var(--border)] [&_th]:bg-[var(--muted)] [&_th]:px-[8px] [&_th]:py-[4px] [&_th]:text-left [&_ul]:list-disc [&_ul]:pl-[22px]">
			<ReactMarkdown
				remarkPlugins={[remarkGfm]}
				components={{
					a: ({ href, children }) =>
						isSafeHref(href) ? (
							<a href={href} target="_blank" rel="noreferrer noopener">
								{children}
							</a>
						) : (
							<span>{children}</span>
						),
					img: ({ src, alt }) =>
						typeof src === "string" && /^(data:|blob:)/.test(src) ? (
							<img src={src} alt={alt ?? ""} className="max-w-full" />
						) : (
							<span className="text-[var(--muted-foreground)]">
								[{alt || "image"}]
							</span>
						),
					code: ({ className, children }) => {
						const language = /language-([\w-]+)/.exec(className ?? "")?.[1];
						if (language === "mermaid") {
							return (
								<Suspense fallback={<code className={className}>{children}</code>}>
									<MermaidDiagram source={codeText(children).replace(/\n$/, "")} />
								</Suspense>
							);
						}
						return <code className={className}>{children}</code>;
					},
				}}
			>
				{text}
			</ReactMarkdown>
		</div>
	);
}
