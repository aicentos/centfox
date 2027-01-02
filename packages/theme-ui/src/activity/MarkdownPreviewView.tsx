import { chatUrlTransform, resolveMarkdownLinkTarget } from "../markdown/markdown-link";
import { cn } from "@centfox-org/ui";
import { MarkdownHostProvider } from "../markdown/host";
import type { MarkdownHost } from "../markdown/host";
import { MarkdownImage } from "../markdown/MarkdownImage";
import type { MarkdownImageLayout } from "../markdown/MarkdownImage";
import { Fragment, createContext, memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, JSX, MouseEvent, ReactNode } from "react";
import { flushSync } from "react-dom";
import ReactMarkdown from "react-markdown";
import type { Components, Options as ReactMarkdownOptions } from "react-markdown";
import remarkGfm from "remark-gfm";
import {
	MarkdownTable,
	MarkdownTableBody,
	MarkdownTableCell,
	MarkdownTableHead,
	MarkdownTableHeaderCell,
	MarkdownTableRow,
} from "../shared/MarkdownTable";
import { useMarkdownDefinition } from "../markdown/definition";
import { BuiltinCodeBlock, Formula } from "../markdown/builtin-renderers";
import { splitMarkdownForProgressiveRender } from "../markdown/progressive-chunks";
import { createRichRemarkPlugins, documentRemarkPlugins, richRemarkPlugins } from "../markdown/rich-syntax";
import { DocumentImage, InsideDocumentLink } from "../markdown/DocumentImage";
import { documentLinkPath, findDocumentAnchor, mayContainHtml, rehypeDocumentHtml } from "../markdown/document-html";
import rehypeRaw from "rehype-raw";
import { sanitizeInlineHtml } from "../markdown/raw-html";
import { SvgPreview } from "../markdown/SvgPreview";
import { WebsiteIcon } from "../markdown/WebsiteIcon";
import { defaultRichContentLabels } from "../markdown/rich-labels";
import type { MarkdownLabels } from "../markdown/rich-labels";
import type { HastElement } from "../markdown/nodes";

export interface MarkdownPreviewViewProps {
	host?: MarkdownHost;
	content: string;
	theme: "light" | "dark";
	/** Host opens http(s)/mailto/tel links (e.g. via shell.openExternal). */
	onOpenExternal: (href: string) => void;
	/** Opens a file the document links to; the path is as written, relative to the document. */
	onOpenFile?: (path: string) => void;
	/**
	 * Lay the content out as a document, the way GitHub shows a README: the safe subset of
	 * HTML is rendered in place and images flow with the text.
	 */
	documentHtml?: boolean;
	/**
	 * Host opens a local file referenced by the document (relative links, `file://`, absolute paths).
	 * A preview is a rendered document, not a page: letting a relative `./other.md` reach the
	 * anchor's default navigation unloads the whole renderer. When set, file links render as
	 * in-place buttons (badges stay furniture) instead of anchors routed through `onOpenFile`.
	 */
	onOpenLocalFile?: (path: string) => void;
	/** Alias of `documentHtml` kept for existing callers: render inline HTML instead of dropping it. */
	allowInlineHtml?: boolean;
	/** Image sizing outside document mode; `document` lets figures fill the text column. */
	imageLayout?: MarkdownImageLayout;
	labels?: MarkdownLabels;
	className?: string;
}

const LINK_CLASS = "text-primary underline decoration-primary/30 hover:decoration-primary";
/** A link that is just an image keeps its image's own shape: no underline, no colour. */
const IMAGE_LINK_CLASS = "inline-flex align-middle";
/** Mirrors the chat transcript's local-file badge, so a reference looks the same in both places. */
const FILE_LINK_CLASS =
	"inline-flex max-w-full items-center gap-1 rounded-md border border-primary/25 bg-primary/10 px-1.5 py-px align-middle text-[13px] font-medium text-primary no-underline transition-colors hover:bg-primary/20";

const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

type FrontmatterEntry = { key: string; value: string; depth: number };

function parseFrontmatter(raw: string): { entries: FrontmatterEntry[]; body: string } | null {
	const match = raw.match(FRONTMATTER_RE);
	if (!match) return null;
	const block = match[1] ?? "";
	const entries: FrontmatterEntry[] = [];
	for (const line of block.split(/\r?\n/)) {
		if (!line.trim()) continue;
		const indent = line.match(/^\s*/)?.[0].length ?? 0;
		const depth = Math.floor(indent / 2);
		const rest = line.slice(indent);
		const colon = rest.indexOf(":");
		if (colon === -1) {
			entries.push({ key: "", value: rest.trim(), depth });
			continue;
		}
		const key = rest.slice(0, colon).trim();
		const value = rest
			.slice(colon + 1)
			.trim()
			.replace(/^["']|["']$/g, "");
		entries.push({ key, value, depth });
	}
	return { entries, body: raw.slice(match[0].length) };
}

function Frontmatter({ entries }: { entries: FrontmatterEntry[] }): JSX.Element {
	return (
		<div className="mb-4 overflow-hidden rounded-lg border border-border bg-foreground/[0.03]">
			<div className="border-b border-border/60 px-3 py-1.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground/70">
				Frontmatter
			</div>
			<div className="px-3 py-2">
				<dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[12px] leading-[1.6]">
					{entries.map((entry, i) => (
						<div key={i} className="contents">
							<dt className="font-medium text-muted-foreground" style={{ paddingLeft: `${entry.depth * 12}px` }}>
								{entry.key || "-"}
							</dt>
							<dd className="break-words text-foreground">
								{entry.value || <span className="text-muted-foreground/40">—</span>}
							</dd>
						</div>
					))}
				</dl>
			</div>
		</div>
	);
}

const EXTERNAL_LINK_PROTOCOLS = new Set(["http:", "https:", "mailto:", "tel:"]);
const MARKDOWN_REMARK_PLUGINS = [remarkGfm, ...richRemarkPlugins];
const DOCUMENT_REMARK_PLUGINS = [remarkGfm, ...documentRemarkPlugins];
/** Same pipeline, but ordinary inline elements stay markup for the sanitizer instead of becoming source blocks. */
const INLINE_HTML_REMARK_PLUGINS = [remarkGfm, ...createRichRemarkPlugins({ inlineHtml: true })];
/** Sanitizing prefixes every id once; without this, footnote ids would be prefixed twice. */
const DOCUMENT_REHYPE_OPTIONS = { clobberPrefix: "" };
const DEFAULT_LABELS: MarkdownLabels = { copy: "Copy code", copied: "Copied" };

function isExternalLink(href: string | undefined): href is string {
	if (!href) return false;
	try {
		return EXTERNAL_LINK_PROTOCOLS.has(new URL(href).protocol);
	} catch {
		return false;
	}
}

/** True inside an HTML table without a header row, which READMEs use for page layout. */
const InsideLayoutTable = createContext(false);

interface AlignedBlockProps {
	children?: ReactNode;
	id?: string;
	/** Obsolete in HTML, but what READMEs use to centre their header. */
	align?: string;
}

function alignStyle(align: string | undefined): CSSProperties | undefined {
	return align === "left" || align === "center" || align === "right" || align === "justify"
		? { textAlign: align }
		: undefined;
}

function hasDescendant(node: HastElement | undefined, tagName: string): boolean {
	return (node?.children ?? []).some(
		(child) => child.type === "element" && (child.tagName === tagName || hasDescendant(child, tagName)),
	);
}

function TableCell({
	header = false,
	children,
	style,
	width,
	vAlign,
	colSpan,
	rowSpan,
}: {
	header?: boolean;
	children?: ReactNode;
	style?: CSSProperties;
	width?: string | number;
	vAlign?: string;
	colSpan?: number;
	rowSpan?: number;
}): JSX.Element {
	const layout = useContext(InsideLayoutTable);
	if (layout) {
		const Tag = header ? "th" : "td";
		return (
			<Tag
				width={width}
				colSpan={colSpan}
				rowSpan={rowSpan}
				style={{ ...style, ...(vAlign ? { verticalAlign: vAlign } : {}) }}
				className="border border-border/60 px-3 py-2 text-foreground"
			>
				{children}
			</Tag>
		);
	}
	const Cell = header ? MarkdownTableHeaderCell : MarkdownTableCell;
	return (
		<Cell style={style} colSpan={colSpan} rowSpan={rowSpan}>
			{children}
		</Cell>
	);
}

/** Picks the `<source>` for the current theme, the only condition READMEs commonly use. */
function themedPictureSource(node: HastElement | undefined, theme: "light" | "dark"): string | undefined {
	for (const child of node?.children ?? []) {
		if (child.type !== "element" || child.tagName !== "source") continue;
		const { media, srcSet } = child.properties ?? {};
		if (typeof media !== "string" || !new RegExp(`prefers-color-scheme:\\s*${theme}`, "i").test(media)) continue;
		const candidate = String(srcSet ?? "").trim().split(/,?\s+/)[0];
		if (candidate) return chatUrlTransform(candidate, "src");
	}
	return undefined;
}

const PictureSource = createContext<string | undefined>(undefined);

/** The part of a hast node the media-row check reads; react-markdown passes the full `Element`. */
interface MediaNode {
	type: string;
	tagName?: string;
	value?: string;
	children?: MediaNode[];
}

/**
 * A paragraph whose content is nothing but images (optionally each wrapped in a link).
 *
 * Those paragraphs become one flex row, so two screenshots side by side each take half the
 * text column instead of keeping their natural size in the middle of a wide pane. A badge
 * line matches the same shape: its images stay at natural size because they are small, but
 * the line itself still centres like the author asked.
 */
function isMediaRow(node: unknown): boolean {
	const children = (node as { children?: MediaNode[] } | undefined)?.children;
	if (!children || children.length === 0) return false;
	const meaningful = children.filter((child) => child.type !== "text" || (child.value ?? "").trim() !== "");
	if (meaningful.length === 0) return false;
	return meaningful.every((child) => {
		if (child.type !== "element") return false;
		const tag = (child.tagName ?? "").toLowerCase();
		if (tag === "img") return true;
		if (tag !== "a") return false;
		return (child.children ?? []).some(
			(nested) => nested.type === "element" && (nested.tagName ?? "").toLowerCase() === "img",
		);
	});
}

/** A link whose whole content is one image: a badge, a logo, a linked banner. */
function isImageLink(node: unknown): boolean {
	const children = (node as { children?: MediaNode[] } | undefined)?.children ?? [];
	const meaningful = children.filter((child) => child.type !== "text" || (child.value ?? "").trim() !== "");
	return (
		meaningful.length > 0 &&
		meaningful.every((child) => child.type === "element" && (child.tagName ?? "").toLowerCase() === "img")
	);
}

/** `align="center"` arrives as `text-center` from the sanitizer; carry it onto the row. */
function justifyFor(className: string | undefined): string | undefined {
	if (/\btext-right\b/.test(className ?? "")) return "justify-end";
	if (/\btext-center\b/.test(className ?? "")) return "justify-center";
	return undefined;
}

export const MarkdownPreviewView = memo(function MarkdownPreviewView({
	content,
	theme,
	onOpenExternal,
	onOpenFile,
	onOpenLocalFile,
	documentHtml: documentHtmlProp = false,
	allowInlineHtml = false,
	imageLayout = "inline",
	labels = DEFAULT_LABELS,
	host,
	className,
}: MarkdownPreviewViewProps): JSX.Element {
	const documentHtml = documentHtmlProp || allowInlineHtml;
	const definition = useMarkdownDefinition();
	const parsed = parseFrontmatter(content);
	const body = parsed?.body ?? content;

	const chunks = useMemo(() => splitMarkdownForProgressiveRender(body), [body]);
	const { count: mountedChunks, mountAll } = useProgressiveChunkCount(chunks.length);
	const bodyRef = useRef<HTMLDivElement>(null);
	const scrollToAnchor = useCallback(
		(fragment: string) => {
			const container = bodyRef.current;
			if (!container) return;
			let target = findDocumentAnchor(container, fragment);
			if (!target) {
				// It may be in a section that has not been rendered yet.
				flushSync(mountAll);
				target = findDocumentAnchor(container, fragment);
			}
			target?.scrollIntoView({ block: "start" });
		},
		[mountAll],
	);

	const components = useMemo<Components>(() => {
		const handleLinkClick = (event: MouseEvent<HTMLAnchorElement>, href: string | undefined) => {
			// Nothing in a document may navigate the application window itself.
			event.preventDefault();
			if (!href) return;
			if (isExternalLink(href)) {
				onOpenExternal(href);
				return;
			}
			if (href.startsWith("#")) {
				scrollToAnchor(href);
				return;
			}
			const path = documentLinkPath(href);
			if (path) onOpenFile?.(path);
		};

		return {
			h1: ({ children, id, align, className }: AlignedBlockProps & { className?: string }) => (
				<h1 id={id} style={alignStyle(align)} className={cn("mb-3 mt-4 text-[18px] font-bold leading-tight text-foreground", className)}>{children}</h1>
			),
			h2: ({ children, id, align }: AlignedBlockProps) => (
				<h2 id={id} style={alignStyle(align)} className="mb-2 mt-3.5 text-[16px] font-bold leading-tight text-foreground">{children}</h2>
			),
			h3: ({ children, id, align }: AlignedBlockProps) => (
				<h3 id={id} style={alignStyle(align)} className="mb-2 mt-3 text-[14px] font-semibold leading-tight text-foreground">{children}</h3>
			),
			h4: ({ children, id, align }: AlignedBlockProps) => <h4 id={id} style={alignStyle(align)} className="mb-1.5 mt-2.5 text-[13px] font-semibold text-foreground">{children}</h4>,
			h5: ({ children, id, align }: AlignedBlockProps) => <h5 id={id} style={alignStyle(align)} className="mb-1.5 mt-2 text-[12px] font-semibold text-foreground">{children}</h5>,
		h6: ({ children, id, align }: AlignedBlockProps) => <h6 id={id} style={alignStyle(align)} className="mb-1.5 mt-2 text-[12px] font-semibold text-muted-foreground">{children}</h6>,
		p: ({ children, id, align, className, node }: AlignedBlockProps & { className?: string; node?: unknown }) => {
			const mediaRow = imageLayout === "document" && !documentHtmlProp && isMediaRow(node);
			return (
				<p
					id={id}
					style={alignStyle(align)}
					className={cn(
						"my-1.5 text-[13px] leading-[1.6] text-foreground",
						mediaRow && "flex flex-wrap items-center gap-3",
						mediaRow && justifyFor(className),
						className,
					)}
					{...(mediaRow ? { "data-md-media-row": "" } : {})}
				>
					{children}
				</p>
			);
		},
		div: ({ children, className }: { children?: ReactNode; className?: string }) => <div className={className}>{children}</div>,
		figcaption: ({ children, className }: { children?: ReactNode; className?: string }) => (
			<figcaption className={cn("mt-1 text-[12px] text-muted-foreground", className)}>{children}</figcaption>
		),
			ul: ({ children }) => (
				<ul className="md-bullet-list my-1.5 text-[13px] leading-[1.6] text-foreground">{children}</ul>
			),
			ol: ({ children }) => (
				<ol className="my-1.5 ml-4 list-decimal space-y-0.5 text-[13px] leading-[1.6] text-foreground marker:text-primary">
					{children}
				</ol>
			),
			li: ({ children, id }) => <li id={id}>{children}</li>,
			img: documentHtmlProp
				? ({ src, alt, title, width, height }) => (
						<PictureSource.Consumer>
							{(themed) => (
								<DocumentImage src={themed ?? src} alt={alt} title={title} width={width} height={height} labels={labels} />
							)}
						</PictureSource.Consumer>
					)
				: ({ src, alt, title }) => <MarkdownImage src={src} alt={alt} title={title} labels={labels} layout={imageLayout} />,
			picture: ({ node, children }) => (
				<PictureSource.Provider value={themedPictureSource(node as HastElement | undefined, theme)}>
					{children}
				</PictureSource.Provider>
			),
			source: () => null,
			center: ({ children }: { children?: ReactNode }) => <div className="text-center">{children}</div>,
			kbd: ({ children }) => (
				<kbd className="rounded bg-foreground/[0.08] px-1.5 py-0.5 font-mono text-[11px] text-foreground">{children}</kbd>
			),
			details: ({ children, open }) => (
				<details open={open} className="my-2 text-[13px] leading-[1.6] text-foreground">
					{children}
				</details>
			),
			summary: ({ children }) => <summary className="cursor-pointer font-medium">{children}</summary>,
			code: ({ className, children }) => {
				const raw = String(children);
				if (className?.includes("math-inline") || className?.includes("math-display")) {
					return <Formula source={raw.replace(/\n$/, "")} display={className.includes("math-display")} labels={labels} />;
				}
				const isBlock = (className?.startsWith("language-") ?? false) || raw.includes("\n");
				if (isBlock) {
					const lang = className?.replace("language-", "") ?? "";
					const code = raw.replace(/\n$/, "");
					const CodeBlock = definition.codeBlock ?? BuiltinCodeBlock;
					return (
						<CodeBlock lang={lang} code={code} theme={theme} labels={labels} />
					);
				}
				return <code data-md-inline-code="" className="rounded bg-foreground/[0.08] px-1 py-0.5 text-[12px] text-foreground">{children}</code>;
			},
			pre: ({ children }) => <>{children}</>,
			blockquote: ({ children }) => (
				<blockquote className="my-2 border-l-2 border-primary/10 pl-3 text-[13px] italic text-muted-foreground">
					{children}
				</blockquote>
			),
			table: ({ node, children }) =>
				documentHtml && !hasDescendant(node as HastElement | undefined, "thead") ? (
					<InsideLayoutTable.Provider value={true}>
						<table className="my-3 w-full border-collapse text-[13px] leading-[1.6]">{children}</table>
					</InsideLayoutTable.Provider>
				) : (
					<InsideLayoutTable.Provider value={false}>
						<MarkdownTable fontSizeClass="text-[12px]">{children}</MarkdownTable>
					</InsideLayoutTable.Provider>
				),
			thead: ({ children }) => <MarkdownTableHead>{children}</MarkdownTableHead>,
			tbody: ({ children }) => <MarkdownTableBody>{children}</MarkdownTableBody>,
			tr: ({ children }) => <MarkdownTableRow>{children}</MarkdownTableRow>,
			th: ({ node: _node, ...cell }) => <TableCell header {...cell} />,
			td: ({ node: _node, ...cell }) => <TableCell {...cell} />,
			hr: () => <hr className="my-3 border-border" />,
			a: ({ node, href, id, children }) => {
				const imageLink = isImageLink(node);
				if (onOpenLocalFile) {
					const target = resolveMarkdownLinkTarget(href);
					if (target.kind === "file") {
						return (
							<button
								type="button"
								title={target.path}
								className={imageLink ? IMAGE_LINK_CLASS : FILE_LINK_CLASS}
								onClick={() => onOpenLocalFile(target.path.replace(/[?#].*$/, ""))}
							>
								<InsideDocumentLink.Provider value={true}>{children}</InsideDocumentLink.Provider>
							</button>
						);
					}
				}
				return (
				<a
					id={id}
					href={href}
					className={imageLink ? IMAGE_LINK_CLASS : LINK_CLASS}
					target={href && isExternalLink(href) ? "_blank" : undefined}
					rel={href && isExternalLink(href) ? "noopener noreferrer" : undefined}
					onClick={(event) => handleLinkClick(event, href)}
				>
					{href && !imageLink && /^https?:\/\//i.test(href) && !(documentHtml && hasDescendant(node as HastElement | undefined, "img")) && (
						<>
							<WebsiteIcon href={href} />{" "}
						</>
					)}
					<InsideDocumentLink.Provider value={true}>{children}</InsideDocumentLink.Provider>
				</a>
				);
			},
			strong: ({ children }) => <strong className="font-semibold text-foreground">{children}</strong>,
			em: ({ children }) => <em className="italic">{children}</em>,
			"centfox-svg": ({ node }: { node?: HastElement }) => {
				const source = node?.properties?.source;
				const rich = labels.rich ?? defaultRichContentLabels;
				return typeof source === "string" ? <SvgPreview source={source} label={rich.svg} failed={rich.failed} /> : null;
			},
			...definition.components,
			...definition.elements,
		};
	}, [theme, onOpenExternal, onOpenFile, onOpenLocalFile, scrollToAnchor, documentHtml, definition, labels, imageLayout]);

	const remarkPlugins = useMemo(
		() => [
			...(documentHtmlProp ? DOCUMENT_REMARK_PLUGINS : allowInlineHtml ? INLINE_HTML_REMARK_PLUGINS : MARKDOWN_REMARK_PLUGINS),
			...(definition.remarkPlugins ?? []),
		],
		[definition.remarkPlugins, documentHtmlProp, allowInlineHtml],
	);
	const htmlRehypePlugins = useMemo<ReactMarkdownOptions["rehypePlugins"]>(
		() => [
			[rehypeDocumentHtml, { extensionTags: Object.keys(definition.elements ?? {}) }],
			...(definition.rehypePlugins ?? []),
		],
		[definition.elements, definition.rehypePlugins],
	);
	const inlineRehypePlugins = useMemo<ReactMarkdownOptions["rehypePlugins"]>(
		() => [rehypeRaw, sanitizeInlineHtml, ...(definition.rehypePlugins ?? [])],
		[definition.rehypePlugins],
	);
	const progressive = chunks.length > 1;

	return (
		<MarkdownHostProvider host={host}><div ref={bodyRef} className={cn("markdown-body break-words p-4", className)}>
			{parsed && parsed.entries.length > 0 && <Frontmatter entries={parsed.entries} />}
			{chunks.slice(0, mountedChunks).map((chunk, index) => {
				const html = documentHtml && mayContainHtml(chunk);
				const rendered = (
					<MarkdownChunk
						markdown={chunk}
						remarkPlugins={remarkPlugins}
						rehypePlugins={html ? (documentHtmlProp ? htmlRehypePlugins : inlineRehypePlugins) : definition.rehypePlugins}
						remarkRehypeOptions={html ? DOCUMENT_REHYPE_OPTIONS : undefined}
						components={components}
					/>
				);
				return progressive ? (
					// Off-screen sections skip layout and paint; "auto" remembers each measured height.
					<div key={index} style={PROGRESSIVE_CHUNK_STYLE}>
						{rendered}
					</div>
				) : (
					<Fragment key={index}>{rendered}</Fragment>
				);
			})}
		</div></MarkdownHostProvider>
	);
});

const PROGRESSIVE_CHUNK_STYLE = { contentVisibility: "auto", containIntrinsicSize: "auto 800px" } as const;
/** Sections rendered in the first frame; enough to fill the pane. */
const INITIAL_CHUNKS = 2;

const MarkdownChunk = memo(function MarkdownChunk({
	markdown,
	remarkPlugins,
	rehypePlugins,
	remarkRehypeOptions,
	components,
}: {
	markdown: string;
	remarkPlugins: ReactMarkdownOptions["remarkPlugins"];
	rehypePlugins: ReactMarkdownOptions["rehypePlugins"];
	remarkRehypeOptions: ReactMarkdownOptions["remarkRehypeOptions"];
	components: Components;
}): JSX.Element {
	return (
		<ReactMarkdown
			urlTransform={chatUrlTransform}
			remarkPlugins={remarkPlugins}
			rehypePlugins={rehypePlugins}
			remarkRehypeOptions={remarkRehypeOptions}
			components={components}
		>
			{markdown}
		</ReactMarkdown>
	);
});

/**
 * Parsing and rendering a large document in one task blocks the window for seconds. The
 * first sections render at once and the rest are added one per idle period, so the preview
 * appears immediately and input stays responsive while it fills in.
 */
function useProgressiveChunkCount(total: number): { count: number; mountAll: () => void } {
	const [count, setCount] = useState(() => Math.min(total, INITIAL_CHUNKS));
	useEffect(() => {
		if (count >= total) return;
		const handle = scheduleIdle(() => setCount((current) => Math.min(total, current + 1)));
		return () => cancelIdle(handle);
	}, [count, total]);
	const mountAll = useCallback(() => setCount(Number.MAX_SAFE_INTEGER), []);
	return { count: Math.min(count, total), mountAll };
}

function scheduleIdle(callback: () => void): number {
	if (typeof window !== "undefined" && typeof window.requestIdleCallback === "function") {
		return window.requestIdleCallback(callback, { timeout: 200 });
	}
	return setTimeout(callback, 16) as unknown as number;
}

function cancelIdle(handle: number): void {
	if (typeof window !== "undefined" && typeof window.cancelIdleCallback === "function") {
		window.cancelIdleCallback(handle);
		return;
	}
	clearTimeout(handle);
}
