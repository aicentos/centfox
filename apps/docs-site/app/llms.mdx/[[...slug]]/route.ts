import { getLLMText } from "@/lib/get-llm-text";
import { getRequestLanguage, isDocsLanguage, type DocsLanguage } from "@/lib/i18n";
import { createMarkdownResponse } from "@/lib/markdown-response";
import { toAbsoluteUrl } from "@/lib/site";
import { source } from "@/lib/source";

export const revalidate = false;

// 静态导出时预生成每页的 markdown（zh 无前缀、en 带 en/ 前缀，与页面 URL 口径一致）。
export function generateStaticParams() {
	return (["zh", "en"] as const).flatMap((language) =>
		source.getPages(language).map((page) => ({
			slug: [
				...(language === "en" ? ["en"] : []),
				...(page.slugs.length
					? [...page.slugs.slice(0, -1), `${page.slugs.at(-1)}.md`]
					: ["index.md"]),
			],
		})),
	);
}

interface RouteContext {
	params: Promise<{ slug?: string[] }>;
}

export async function GET(request: Request, context: RouteContext): Promise<Response> {
	const { slug } = await context.params;
	const requestedLanguage = slug?.[0];
	const language: DocsLanguage =
		requestedLanguage && isDocsLanguage(requestedLanguage)
			? requestedLanguage
			: process.env.DOCS_STATIC_EXPORT === "1"
				? "zh"
				: getRequestLanguage(request);
	const pageSlug = requestedLanguage === language ? slug?.slice(1) : slug;
	const strippedSlug = pageSlug?.map((part, index) =>
		index === pageSlug.length - 1 ? part.replace(/\.md$/u, "") : part,
	);
	const normalizedSlug =
		strippedSlug?.length === 1 && strippedSlug[0] === "index" ? undefined : strippedSlug;
	const page = source.getPage(normalizedSlug, language);

	if (!page) {
		return new Response("Not found", { status: 404 });
	}

	// The proxy adds the language to the path; the public `.md` URL never names it.
	return createMarkdownResponse(await getLLMText(page), {
		languageInUrl: false,
		canonicalUrl: toAbsoluteUrl(page.url),
	});
}
