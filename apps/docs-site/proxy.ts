import { createI18nMiddleware } from "fumadocs-core/i18n/middleware";
import { isMarkdownPreferred } from "fumadocs-core/negotiation";
import { NextResponse, type NextProxy } from "next/server";
import { docsI18n } from "./lib/i18n";
import { toAbsoluteUrl, toMarkdownPath } from "./lib/site";

const localize = createI18nMiddleware(docsI18n);

export const proxy: NextProxy = async (request, event) => {
	const path = request.nextUrl.pathname;
	const markdown = path.endsWith(".md") ? path : toMarkdownPath(path);
	// 先协商格式，避免隐藏语言前缀覆盖 Markdown 的显式语言参数。
	if (path.endsWith(".md") || isMarkdownPreferred(request, { markdownMediaTypes: ["text/markdown"] })) {
		const target = request.nextUrl.clone();
		target.pathname = "/llms.mdx" + markdown.slice(0, -3);
		return NextResponse.rewrite(target);
	}

	const response = (await localize(request, event)) ?? NextResponse.next();
	response.headers.append("Vary", "Accept, Accept-Language, Cookie");
	response.headers.append("Link", `<${toAbsoluteUrl(markdown)}>; rel="alternate"; type="text/markdown"`);
	response.headers.append("Link", `<${toAbsoluteUrl("/llms.txt")}>; rel="describedby"`);
	return response;
};

export const config = {
	matcher: [
		"/((?!api|_next|images|llms|opengraph-image|twitter-image|robots\\.txt|sitemap\\.xml|favicon\\.svg).*)",
	],
};
