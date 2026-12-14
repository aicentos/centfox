import { Analytics } from "@vercel/analytics/next";
import { cn } from "@/lib/cn";
import { displaySerif } from "@/lib/fonts";
import { getRequestLanguage, localeConfig } from "@/lib/i18n";
import { buildRootMetadata } from "@/lib/seo/metadata";
import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import "./global.css";

export const metadata: Metadata = buildRootMetadata();

/* 浏览器 chrome 颜色跟随站点双主题底色（--centfox-paper） */
export const viewport: Viewport = {
	themeColor: [
		{ media: "(prefers-color-scheme: light)", color: "#fffdf9" },
		{ media: "(prefers-color-scheme: dark)", color: "#191817" },
	],
};

export default async function RootLayout({ children }: { children: ReactNode }) {
	// 静态导出没有请求头：默认中文，英文页由 DocsProvider 在客户端修正 html lang。
	const language =
		process.env.DOCS_STATIC_EXPORT === "1"
			? "zh"
			: getRequestLanguage(
					new Request("https://centfox.aicentos.com/docs/", { headers: await headers() }),
				);

	return (
		<html
			lang={localeConfig[language].htmlLang}
			className={cn(displaySerif.variable, "scroll-smooth border-t-2 border-centfox-coral")}
			suppressHydrationWarning
		>
			<body className="flex min-h-screen flex-col bg-fd-background text-fd-foreground">
				{children}
				<Analytics />
			</body>
		</html>
	);
}
