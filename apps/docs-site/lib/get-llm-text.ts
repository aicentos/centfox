import { llms } from "fumadocs-core/source";
import { getRequestLanguage, isDocsLanguage, localeConfig, type DocsLanguage } from "./i18n";
import { toAbsoluteUrl, toMarkdownPath } from "./site";
import { source } from "./source";

export function markdownLanguage(request: Request): DocsLanguage {
	const lang = new URL(request.url).searchParams.get("lang");
	return lang && isDocsLanguage(lang) ? lang : getRequestLanguage(request);
}

export function markdownResponse(text: string, language: DocsLanguage, canonical: string): Response {
	const index = toAbsoluteUrl("/llms.txt") + "?lang=" + language;
	return new Response(text, {
		headers: {
			"Content-Type": "text/markdown; charset=utf-8",
			"Content-Language": localeConfig[language].intlLocale,
			Vary: "Accept, Accept-Language, Cookie",
			Link: `<${canonical}>; rel="canonical", <${index}>; rel="describedby"`,
		},
	});
}

export async function getLLMIndex(language?: string): Promise<string> {
	const index = await llms(source).index(language);
	// 只处理目录中的站内链接，保留外链与正文代码示例。
	return index.replace(/\]\((\/(?!\/)[^)]*)\)/gu, (_, path: string) => {
		const url = new URL(toAbsoluteUrl(toMarkdownPath(path)));
		if (language) url.searchParams.set("lang", language);
		return `](${url.href})`;
	});
}

export async function getLLMText(page: (typeof source)["$inferPage"]): Promise<string> {
	const processed = page.url === "/" ? await getLLMIndex(page.locale) : await page.data.getText("processed");
	const description = page.data.description ? `\n> ${page.data.description}\n` : "";
	return `# ${page.data.title}\n${description}\nCanonical page: ${toAbsoluteUrl(page.url)}\n\n${processed}`;
}
