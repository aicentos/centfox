import { createMDX } from "fumadocs-mdx/next";

/** @type {import("next").NextConfig} */
const securityHeaders = [
	{ key: "X-Content-Type-Options", value: "nosniff" },
	{ key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
	{ key: "X-Frame-Options", value: "SAMEORIGIN" },
	{ key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const staticExport = process.env.DOCS_STATIC_EXPORT === "1";

const config = {
	reactStrictMode: true,
	trailingSlash: true,
	// 静态导出模式：挂到官网 Pages 的 /docs 子路径（见 deploy-website.yml）。
	// 默认仍是 Vercel SSR，语言协商/搜索 API 行为不变。
	...(staticExport
		? { output: "export", basePath: "/docs", images: { unoptimized: true } }
		: {}),
	async headers() {
		return [{ source: "/:path*", headers: securityHeaders }];
	},
};

export default createMDX()(config);
