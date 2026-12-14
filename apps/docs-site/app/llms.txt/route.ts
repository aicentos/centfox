import { getLLMIndex, markdownLanguage, markdownResponse } from "@/lib/get-llm-text";
import { getDocsMessages } from "@/lib/i18n";
import { site, toAbsoluteUrl } from "@/lib/site";

export const revalidate = false;

export async function GET(request: Request): Promise<Response> {
	const language = process.env.DOCS_STATIC_EXPORT === "1" ? "zh" : markdownLanguage(request);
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

	return markdownResponse(`${index}${extras}`, language, toAbsoluteUrl("/"));
}
