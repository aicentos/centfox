import { getLLMText } from "@/lib/get-llm-text";
import { getRequestLanguage, isDocsLanguage, type DocsLanguage } from "@/lib/i18n";
import { createMarkdownResponse } from "@/lib/markdown-response";
import { source } from "@/lib/source";

export const revalidate = false;

export async function GET(request: Request): Promise<Response> {
	// 静态导出预渲染时读 request.url 会被 Next 判定为动态渲染并让导出失败，
	// 所以静态模式必须在触碰 request 之前定死语言（与 llms.mdx 的 zh 无前缀口径一致）。
	const staticExport = process.env.DOCS_STATIC_EXPORT === "1";
	const requested = staticExport ? null : new URL(request.url).searchParams.get("lang");
	const languageInUrl = requested !== null && isDocsLanguage(requested);
	const language: DocsLanguage = staticExport ? "zh" : languageInUrl ? requested : getRequestLanguage(request);
	const pages = await Promise.all(source.getPages(language).map(getLLMText));
	return createMarkdownResponse(pages.join("\n\n---\n\n"), { languageInUrl });
}
