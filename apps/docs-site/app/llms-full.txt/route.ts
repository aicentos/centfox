import { getLLMText, markdownLanguage, markdownResponse } from "@/lib/get-llm-text";
import { toAbsoluteUrl } from "@/lib/site";
import { source } from "@/lib/source";

export const revalidate = false;

export async function GET(request: Request): Promise<Response> {
	const language = process.env.DOCS_STATIC_EXPORT === "1" ? "zh" : markdownLanguage(request);
	const pages = await Promise.all(source.getPages(language).map(getLLMText));
	return markdownResponse(pages.join("\n\n---\n\n"), language, toAbsoluteUrl("/"));
}
