"use client";

import { DocsMotion } from "@/components/docs-motion";
import { getI18nProvider, localeConfig, type DocsLanguage } from "@/lib/i18n";
import { RootProvider } from "fumadocs-ui/provider/next";
import { useEffect, type ReactNode } from "react";

export function DocsProvider({ language, children }: { language: DocsLanguage; children: ReactNode }) {
	useEffect(() => {
		document.documentElement.lang = localeConfig[language].htmlLang;
	}, [language]);

	return (
		<RootProvider
			search={
				process.env.NEXT_PUBLIC_DOCS_STATIC_EXPORT === "1"
					? { options: { type: "static" } }
					: undefined
			}
			i18n={{
				...getI18nProvider(language),
				onLocaleChange: (nextLanguage) => {
					document.cookie = `FD_LOCALE=${encodeURIComponent(nextLanguage)}; Path=/; Max-Age=31536000; SameSite=Lax`;
					if (process.env.NEXT_PUBLIC_DOCS_STATIC_EXPORT === "1") {
						// 静态导出：中文在 /docs，英文在 /docs/en，靠路径切换。
						const path = window.location.pathname.replace(/^\/docs(\/en)?(?=\/|$)/, "");
						window.location.href = `/docs${nextLanguage === "en" ? "/en" : ""}${path || "/"}`;
						return;
					}
					window.location.reload();
				},
			}}
		>
			{children}
			<DocsMotion />
		</RootProvider>
	);
}
