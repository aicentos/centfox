import { useTranslation } from "@centfox-org/plugin-sdk";
import type { JSX } from "react";
import { useEffect, useRef, useState } from "react";
import { type MermaidDiagram as MermaidSummary, parseMermaid } from "./parsers";

/**
 * Real Mermaid rendering. The mermaid library (multi-MB with its diagram
 * grammars) is dynamically imported only when a diagram is shown, rendered
 * with `securityLevel: "strict"` (labels sanitised, no click bindings /
 * scripts from untrusted source), themed from the host's `data-mode`, and
 * any failure degrades to the textual node/edge summary plus source.
 */

let renderCounter = 0;

function hostTheme(): "dark" | "default" {
	return document.documentElement.getAttribute("data-mode") === "light" ? "default" : "dark";
}

type RenderState =
	| { status: "loading" }
	| { status: "ready"; svg: string }
	| { status: "error" };

export function MermaidDiagram({ source }: { source: string }): JSX.Element {
	const { t } = useTranslation();
	const [state, setState] = useState<RenderState>({ status: "loading" });
	const [theme, setTheme] = useState(hostTheme);
	const containerRef = useRef<HTMLDivElement | null>(null);

	useEffect(() => {
		const observer = new MutationObserver(() => setTheme(hostTheme()));
		observer.observe(document.documentElement, {
			attributes: true,
			attributeFilter: ["data-mode"],
		});
		return () => observer.disconnect();
	}, []);

	useEffect(() => {
		let cancelled = false;
		setState({ status: "loading" });
		void (async () => {
			try {
				const { default: mermaid } = await import("mermaid");
				mermaid.initialize({
					startOnLoad: false,
					securityLevel: "strict",
					suppressErrorRendering: true,
					theme,
					htmlLabels: false,
					flowchart: { htmlLabels: false },
					maxTextSize: 100_000,
					maxEdges: 1000,
				});
				renderCounter += 1;
				const { svg } = await mermaid.render(
					`centfox-mermaid-${renderCounter}`,
					source,
					containerRef.current ?? undefined,
				);
				if (!cancelled) setState({ status: "ready", svg });
			} catch {
				if (!cancelled) setState({ status: "error" });
			}
		})();
		return () => {
			cancelled = true;
		};
	}, [source, theme]);

	if (state.status === "ready") {
		return (
			<div
				ref={containerRef}
				className="flex justify-center overflow-x-auto p-[12px] [&_svg]:h-auto [&_svg]:max-w-full"
				// mermaid output under securityLevel:"strict" is sanitised SVG.
				// biome-ignore lint/security/noDangerouslySetInnerHtml: sanitised by mermaid strict mode
				dangerouslySetInnerHTML={{ __html: state.svg }}
			/>
		);
	}
	if (state.status === "loading") {
		return (
			<div ref={containerRef} className="p-[12px] text-[12px] text-[var(--muted-foreground)]">
				{t("state.loading")}
			</div>
		);
	}
	return (
		<div ref={containerRef}>
			<p className="px-[12px] pt-[10px] text-[12px] text-[var(--destructive)]">
				{t("mermaid.renderFailed")}
			</p>
			<MermaidSummaryView diagram={parseMermaid(source)} source={source} />
		</div>
	);
}

/** Textual fallback: node/edge summary extracted without the library. */
export function MermaidSummaryView({
	diagram,
	source,
}: {
	diagram: MermaidSummary;
	source: string;
}): JSX.Element {
	const { t } = useTranslation();
	if (diagram.nodes.length === 0 && diagram.edges.length === 0) {
		return (
			<div className="flex flex-col">
				<div className="px-[12px] pt-[10px] text-[12px] text-[var(--muted-foreground)]">
					{t("mermaid.unparsed")}
				</div>
				<pre className="p-[16px] text-[12px] leading-[1.6] whitespace-pre-wrap break-words text-[var(--foreground)]">
					<code>{source}</code>
				</pre>
			</div>
		);
	}
	const labelOf = (id: string) => diagram.nodes.find((node) => node.id === id)?.label ?? id;
	return (
		<div className="flex flex-col gap-[14px] p-[12px] text-[12px] text-[var(--foreground)]">
			<section>
				<h3 className="mb-[6px] text-[11px] font-bold tracking-wider text-[var(--muted-foreground)] uppercase">
					{t("mermaid.nodes", { count: diagram.nodes.length })}
				</h3>
				<div className="flex flex-wrap gap-[6px]">
					{diagram.nodes.map((node) => (
						<span
							key={node.id}
							className="rounded-full bg-[var(--muted)] px-[9px] py-[3px]"
							title={node.id}
						>
							{node.label}
							{node.label !== node.id && (
								<span className="ml-[5px] text-[var(--muted-foreground)]">{node.id}</span>
							)}
						</span>
					))}
				</div>
			</section>
			<section>
				<h3 className="mb-[6px] text-[11px] font-bold tracking-wider text-[var(--muted-foreground)] uppercase">
					{t("mermaid.edges", { count: diagram.edges.length })}
				</h3>
				<ul className="flex flex-col gap-[3px]">
					{diagram.edges.map((edge, index) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: edges may repeat
						<li key={index} className="flex flex-wrap items-center gap-[6px]">
							<span className="font-medium">{labelOf(edge.from)}</span>
							<span className="text-[var(--muted-foreground)]">
								—{edge.label ? ` ${edge.label} ` : ""}→
							</span>
							<span className="font-medium">{labelOf(edge.to)}</span>
						</li>
					))}
				</ul>
			</section>
			<p className="text-[11px] text-[var(--muted-foreground)]">{t("mermaid.note")}</p>
		</div>
	);
}
