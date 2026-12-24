/**
 * 官网能力市场安装深链：centfox://marketplace/<type>/<slug>
 *
 * 只负责把用户带到客户端能力市场对应条目详情；安装与权限确认仍在客户端内
 * 走既有流程，深链本身不触发任何安装动作。type/slug 做白名单校验，
 * 防止任意 URL 拼进 renderer 路由。
 */

export const MARKETPLACE_DEEP_LINK_TYPES = ["plugin", "skill", "mcp", "bundle", "theme"] as const;
export type MarketplaceDeepLinkType = (typeof MARKETPLACE_DEEP_LINK_TYPES)[number];

export interface MarketplaceDeepLink {
	type: MarketplaceDeepLinkType;
	slug: string;
}

const SLUG_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

export function parseMarketplaceDeepLink(rawUrl: string): MarketplaceDeepLink | undefined {
	let parsed: URL;
	try {
		parsed = new URL(rawUrl);
	} catch {
		return undefined;
	}
	if (parsed.protocol !== "centfox:" || parsed.hostname !== "marketplace") return undefined;
	const segments = parsed.pathname.split("/").filter(Boolean);
	if (segments.length !== 2) return undefined;
	const [type, rawSlug] = segments;
	if (!(MARKETPLACE_DEEP_LINK_TYPES as readonly string[]).includes(type)) return undefined;
	let slug: string;
	try {
		slug = decodeURIComponent(rawSlug);
	} catch {
		return undefined;
	}
	if (!SLUG_PATTERN.test(slug)) return undefined;
	return { type: type as MarketplaceDeepLinkType, slug };
}
