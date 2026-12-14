import { withBasePath } from "@/lib/base-path";
import type { ReactNode } from "react";

type Content = { children: ReactNode };
type Guide = { href: string; title: string; description: string };

export function HomeHero({ children }: Content) {
	return (
		<header className="guide-cover">
			<div>{children}</div>
			<img src={withBasePath("/images/fox-guide.svg")} alt="" width="460" height="290" fetchPriority="high" />
		</header>
	);
}

export function HomeSteps({ children }: Content) {
	return <ol className="guide-steps">{children}</ol>;
}

export function HomeStep({ href, title, description }: Guide) {
	return (
		<li>
			<a href={withBasePath(href)}>
				<strong>{title}</strong>
				<span>{description}</span>
			</a>
		</li>
	);
}

const symbols = {
	workspace: "M3 6a2 2 0 0 1 2-2h5l3 3h6a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 10h18",
	workflow: "M3 3h7v7H3zM14 14h7v7h-7zM6 10v5a3 3 0 0 0 3 3h5M14 6h4v4",
	code: "m7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16",
};

export function HomeIndex({ children }: Content) {
	return <div className="guide-index">{children}</div>;
}

export function HomeIndexGroup({ icon, title, children }: Content & { icon: keyof typeof symbols; title: string }) {
	return (
		<section>
			<h2>
				<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round">
					<path d={symbols[icon]} />
				</svg>
				{title}
			</h2>
			{children}
		</section>
	);
}

export function HomeIndexLink({ href, title, description }: Guide) {
	return (
		<a className="guide-link" href={withBasePath(href)}>
			<strong>{title}</strong>
			<span>{description}</span>
			<span aria-hidden="true">↗</span>
		</a>
	);
}

export function HomeExamples({ children, title }: Content & { title: string }) {
	return (
		<section className="guide-examples">
			<h2>{title}</h2>
			<div>{children}</div>
		</section>
	);
}

export function HomeFooter({ children }: Content) {
	return <footer className="guide-footer">{children}</footer>;
}

/** MDX 里裸写的站内链接：补 basePath 前缀，两种部署形态都对。 */
export function BaseLink({ href, children }: { href: string; children: ReactNode }) {
	return <a href={withBasePath(href)}>{children}</a>;
}
