import { JsonLd } from "@/components/json-ld";
import { DocsKicker } from "@/components/kicker";
import { getMDXComponents } from "@/components/mdx";
import { PageToolbar } from "@/components/page-toolbar";
import { TocActions } from "@/components/toc-actions";
import { getGitLastModified } from "@/lib/seo/last-modified";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { breadcrumbItemsFromSlugs, buildPageJsonLd } from "@/lib/seo/schema";
import { isDocsLanguage, type DocsLanguage } from "@/lib/i18n";
import { getSectionLabel } from "@/lib/site";
import { source } from "@/lib/source";
import {
	DocsBody,
	DocsDescription,
	DocsPage,
	DocsTitle,
} from "fumadocs-ui/layouts/docs/page";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

interface PageProps {
	params: Promise<{ lang: string; slug?: string[] }>;
}

function parseLanguage(value: string): DocsLanguage {
	if (!isDocsLanguage(value)) notFound();
	return value;
}

export default async function Page({ params }: PageProps) {
	const { lang, slug } = await params;
	const language = parseLanguage(lang);
	const page = source.getPage(slug, language);

	if (!page) notFound();

	const MDX = page.data.body;
	const isHome = page.slugs.length === 0;
	const pageTitle = page.data.title;
	const pageDescription = page.data.description;
	const dateModified = page.absolutePath ? getGitLastModified(page.absolutePath) : undefined;
	const jsonLd = buildPageJsonLd({
		title: pageTitle,
		description: pageDescription,
		path: page.url,
		locale: language,
		isHome,
		breadcrumbs: breadcrumbItemsFromSlugs(page.slugs, pageTitle, language),
		dateModified,
	});

	if (isHome) {
		return (
			<>
				<JsonLd data={jsonLd} />
				<DocsPage full breadcrumb={{ enabled: false }} footer={{ enabled: false }} className="docs-home-page">
					<DocsBody className="docs-home-body">
						<MDX components={getMDXComponents(language)} />
					</DocsBody>
				</DocsPage>
			</>
		);
	}

	const sectionLabel = getSectionLabel(page.slugs[0], language);

	return (
		<>
			<JsonLd data={jsonLd} />
			<DocsPage
				toc={page.data.toc}
				full={page.data.full}
				className="pb-20"
				tableOfContent={{
					style: "clerk",
					footer: <TocActions path={page.url} language={language} />,
				}}
			>
				<header className="mt-2">
					<div className="flex items-center justify-between gap-4">
						<DocsKicker className="mb-0">{sectionLabel}</DocsKicker>
						<PageToolbar dateModified={dateModified} locale={language} />
					</div>
					<div className="mt-5 grid gap-3 border-b border-fd-border pb-6">
						<DocsTitle className="m-0 font-display text-[clamp(1.85rem,3vw,2.55rem)] font-semibold leading-tight tracking-tight text-pretty">
							{pageTitle}
						</DocsTitle>
						<DocsDescription className="m-0 max-w-[46rem] text-base leading-7 text-fd-muted-foreground">
							{pageDescription}
						</DocsDescription>
					</div>
					<span className="-mb-px block h-0.5 w-14 bg-centfox-coral" aria-hidden="true" />
				</header>
				<DocsBody className="docs-article-body min-w-0 max-w-[48rem] pt-6">
					<MDX components={getMDXComponents(language)} />
				</DocsBody>
			</DocsPage>
		</>
	);
}

// Every page is known at build time. Without this, each unknown URL a scanner tries is rendered
// and stored as its own 404 page, which uses up the hosting quota for cache writes.
export const dynamicParams = false;

export function generateStaticParams() {
	return source.generateParams("slug", "lang");
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
	const { lang, slug } = await params;
	const language = parseLanguage(lang);
	const page = source.getPage(slug, language);

	if (!page) notFound();

	return buildPageMetadata({
		title: page.data.title,
		description: page.data.description,
		seoDescription: page.data.seoDescription,
		path: page.url,
		locale: language,
		isHome: page.slugs.length === 0,
	});
}
