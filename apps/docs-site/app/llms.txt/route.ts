import { getLLMIndex } from "@/lib/get-llm-text";
import { getDocsMessages, getRequestLanguage, isDocsLanguage, type DocsLanguage } from "@/lib/i18n";
import { createMarkdownResponse } from "@/lib/markdown-response";
import { site } from "@/lib/site";

export const revalidate = false;

export async function GET(request: Request): Promise<Response> {
	const requested = new URL(request.url).searchParams.get("lang");
	const languageInUrl = requested !== null && isDocsLanguage(requested);
	const language: DocsLanguage =
		process.env.DOCS_STATIC_EXPORT === "1" ? "zh" : languageInUrl ? requested : getRequestLanguage(request);
	const text = getDocsMessages(language);
	const index = await getLLMIndex(language);
	const extras = [
		"",
		`## ${text.optional}`,
		"",
		`- [${text.website}](${site.marketingUrl}): ${text.websiteDescription}`,
		`- [${text.downloadApp}](${site.downloadUrl}): ${text.downloadDescription}`,
		`- [GitHub](${site.githubUrl}): ${text.githubDescription}`,
		`- ${text.markdownDescription}`,
		"",
	].join("\n");

	return createMarkdownResponse(`${index}${extras}`, { languageInUrl });
}
