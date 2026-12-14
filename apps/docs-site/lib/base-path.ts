/**
 * 文档站两种部署形态的路径前缀：
 * - 静态导出挂官网 /docs 子路径时为 "/docs"（next.config.mjs 注入）
 * - Vercel SSR 挂根路径时为空
 *
 * Next 的 basePath 只自动处理 next/link、_next 资源与路由，
 * 裸 <img src>、裸 <a href>、metadata icons 不会被加前缀，
 * 这些引用一律过 withBasePath。
 */
export const docsBasePath = process.env.NEXT_PUBLIC_DOCS_BASE_PATH ?? "";

export function withBasePath(path: string): string {
	if (!docsBasePath || !path.startsWith("/") || path.startsWith("//")) return path;
	if (path === docsBasePath || path.startsWith(`${docsBasePath}/`)) return path;
	return `${docsBasePath}${path}`;
}
