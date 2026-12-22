import { getLLMText } from "@/lib/get-llm-text";
import { getRequestLanguage, isDocsLanguage, type DocsLanguage } from "@/lib/i18n";
import { createMarkdownResponse } from "@/lib/markdown-response";
import { source } from "@/lib/source";

export const revalidate = false;

export async function GET(request: Request): Promise<Response> {
	const requested = new URL(request.url).searchParams.get("lang");
	const languageInUrl = requested !== null && isDocsLanguage(requested);
	const language: DocsLanguage =
		process.env.DOCS_STATIC_EXPORT === "1" ? "zh" : languageInUrl ? requested : getRequestLanguage(request);
	const pages = await Promise.all(source.getPages(language).map(getLLMText));
	return createMarkdownResponse(pages.join("\n\n---\n\n"), { languageInUrl });
}
