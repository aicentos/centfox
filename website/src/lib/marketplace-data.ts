/**
 * 能力市场页数据源：运行时拉真实 catalog，不写死条目。
 *
 * 四个来源（与客户端同源）：
 * - 官方 marketplace 索引（gh-pages 的 .centfox/marketplace.json）：插件 / Skill / MCP / 组合包
 * - centfox-plugins catalog：官方可选插件
 * - centfox-skills catalog：官方 Skill
 * - centfox-themes：主题包（fox-dusk plugin.json；主题包在 marketplace 里也有）
 *
 * 每源 raw 主、jsDelivr 备：jsDelivr 分支缓存可达数小时，新发布条目会被旧索引
 * 遮住（2026-12-24 pump-shape 详情空白即此因）；raw 缓存约 5 分钟。
 * 单源失败只让对应分区报错，不拖垮整页。
 */

export type MarketItem = {
	id: string;
	/** 所属分区，详情路由 /marketplace/<section>/<id> 用它防同名碰撞。 */
	section: MarketSectionId;
	name: { zh: string; en: string };
	description: { zh: string; en: string };
	version?: string;
	category?: { zh: string; en: string };
	author?: string;
	license?: string;
	tags?: { zh: string[]; en: string[] };
	/** 最新 release 声明的权限（官方索引 / 官方插件 catalog）；无声明为 undefined，不猜。 */
	permissions?: string[];
	minAppVersion?: string;
	pluginApiVersion?: string;
	/** 组合包成员 slug 列表。 */
	members?: string[];
	/** 可直接下载的安装包（插件 artifact / 官方插件 release 包）；无则走源码 zip 现场打包。 */
	download?: { url: string; filename: string; sha256?: string };
	/** 源码目录坐标，下载为文件时按它打包 zip（技能包可直接导入客户端）。 */
	source?: { repo: string; ref: string; path: string };
	href: string;
};

/** 详情页路径。 */
export function marketDetailPath(item: Pick<MarketItem, "section" | "id">): string {
	return `/marketplace/${item.section}/${encodeURIComponent(item.id)}`;
}

/**
 * 安装深链：唤起客户端打开条目详情并弹权限确认，用户确认后才安装，
 * 网页不静默安装。官方索引条目用其 type；官方可选插件/主题/Skill 在客户端市场里
 * 同属官方源，type 分别映射 plugin/theme/skill。
 */
export function marketInstallLink(item: Pick<MarketItem, "section" | "id">): string {
	const type =
		item.section === "plugins" || item.section === "official"
			? "plugin"
			: item.section === "skills"
				? "skill"
				: item.section === "themes"
					? "theme"
					: item.section;
	return `centfox://marketplace/${type}/${encodeURIComponent(item.id)}?install=1`;
}

export type MarketSectionId = "plugins" | "skills" | "mcp" | "bundles" | "official" | "themes";

export type MarketData = Record<MarketSectionId, MarketItem[] | null>;

const MIRRORS = (repo: string, ref: string, path: string) => [
	`https://raw.githubusercontent.com/aicentos/${repo}/${ref}/${path}`,
	`https://cdn.jsdelivr.net/gh/aicentos/${repo}@${ref}/${path}`,
];

export const MARKET_SOURCES = {
	marketplace: MIRRORS("centfox-official-marketplace", "gh-pages", ".centfox/marketplace.json"),
	plugins: MIRRORS("centfox-plugins", "main", "catalog.json"),
	skills: MIRRORS("centfox-skills", "centfox", "catalog.json"),
	themes: MIRRORS("centfox-themes", "centfox", "themes/fox-dusk/plugin.json"),
} as const;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}
function str(value: unknown): string | undefined {
	return typeof value === "string" && value ? value : undefined;
}
function arr(value: unknown): unknown[] {
	return Array.isArray(value) ? value : [];
}

/** 官方 marketplace 索引 → 按 type 分区。zh 文案在 detail.i18n.zh，缺了回落英文。 */
export function parseMarketplaceIndex(json: unknown): Pick<MarketData, "plugins" | "skills" | "mcp" | "bundles"> {
	const out: Pick<MarketData, "plugins" | "skills" | "mcp" | "bundles"> = {
		plugins: [],
		skills: [],
		mcp: [],
		bundles: [],
	};
	if (!isRecord(json)) return out;
	for (const raw of arr(json.abilities)) {
		if (!isRecord(raw)) continue;
		const slug = str(raw.slug);
		const name = str(raw.name);
		if (!slug || !name) continue;
		const zh = isRecord(raw.detail) && isRecord(raw.detail.i18n) && isRecord(raw.detail.i18n.zh)
			? raw.detail.i18n.zh
			: {};
		const cat = isRecord(raw.categoryI18n) ? raw.categoryI18n : {};
		const sourcePath = isRecord(raw.source) ? str(raw.source.path) : undefined;
		const releases = arr(raw.releases).filter(isRecord);
		const latest = releases[releases.length - 1];
		const members =
			isRecord(raw.config) && Array.isArray(raw.config.members)
				? raw.config.members.filter(isRecord).map((m) => str(m.slug)).filter((v): v is string => Boolean(v))
				: undefined;
		const item: MarketItem = {
			id: slug,
			section:
				raw.type === "plugin"
					? "plugins"
					: raw.type === "skill"
						? "skills"
						: raw.type === "mcp"
							? "mcp"
							: "bundles",
			name: { zh: str(zh.name) ?? name, en: name },
			description: {
				zh: str(zh.description) ?? str(raw.description) ?? "",
				en: str(raw.description) ?? "",
			},
			version: str(raw.version),
			category: str(cat.zh) || str(raw.category)
				? { zh: str(cat.zh) ?? str(raw.category) ?? "", en: str(cat.en) ?? str(raw.category) ?? "" }
				: undefined,
			author: str(raw.author),
			license: str(raw.license),
			tags: {
				zh: arr(zh.tags).filter((t): t is string => typeof t === "string"),
				en: arr(raw.tags).filter((t): t is string => typeof t === "string"),
			},
			permissions: latest
				? arr(latest.permissions).filter((t): t is string => typeof t === "string")
				: undefined,
			minAppVersion: latest ? str(latest.minAppVersion) : undefined,
			pluginApiVersion: latest ? str(latest.pluginApiVersion) : undefined,
			members: members?.length ? members : undefined,
			download: (() => {
				const artifact = latest && isRecord(latest.artifact) ? latest.artifact : undefined;
				const url = artifact ? str(artifact.url) : undefined;
				if (!url) return undefined;
				return { url, filename: url.split("/").pop() ?? `${slug}.zip`, sha256: artifact ? str(artifact.sha256) : undefined };
			})(),
			source: sourcePath
				? { repo: "centfox-official-marketplace", ref: "centfox", path: sourcePath }
				: undefined,
			href: sourcePath
				? `https://github.com/aicentos/centfox-official-marketplace/tree/centfox/${sourcePath}`
				: "https://github.com/aicentos/centfox-official-marketplace",
		};
		if (raw.type === "plugin") out.plugins?.push(item);
		else if (raw.type === "skill") out.skills?.push(item);
		else if (raw.type === "mcp") out.mcp?.push(item);
		else if (raw.type === "bundle") out.bundles?.push(item);
	}
	return out;
}

/** centfox-plugins catalog：name/description 已是 {zh,en}。 */
export function parsePluginsCatalog(json: unknown): MarketItem[] {
	if (!isRecord(json)) return [];
	const out: MarketItem[] = [];
	for (const raw of arr(json.plugins)) {
		if (!isRecord(raw)) continue;
		const id = str(raw.id);
		if (!id) continue;
		const name = isRecord(raw.name) ? raw.name : {};
		const desc = isRecord(raw.description) ? raw.description : {};
		out.push({
			id,
			section: "official",
			name: { zh: str(name.zh) ?? str(name.en) ?? id, en: str(name.en) ?? str(name.zh) ?? id },
			description: { zh: str(desc.zh) ?? str(desc.en) ?? "", en: str(desc.en) ?? str(desc.zh) ?? "" },
			version: str(raw.version),
			category: str(raw.category) ? { zh: str(raw.category) ?? "", en: str(raw.category) ?? "" } : undefined,
			permissions: arr(raw.permissions).filter((t): t is string => typeof t === "string"),
			pluginApiVersion: str(raw.pluginApiVersion),
			download: (() => {
				const latest = isRecord(raw.latest) ? raw.latest : undefined;
				const dl = latest && isRecord(latest.download) ? latest.download : undefined;
				const url = dl ? (str(dl.raw) ?? str(dl.release)) : undefined;
				if (!url) return undefined;
				return { url, filename: url.split("/").pop() ?? `${id}.centfoxpkg`, sha256: latest ? str(latest.sha256) : undefined };
			})(),
			source: { repo: "centfox-plugins", ref: "main", path: `plugins/${id}` },
			href: `https://github.com/aicentos/centfox-plugins/tree/main/plugins/${id}`,
		});
	}
	return out;
}

/** centfox-skills catalog：只有英文描述，中英同文案如实展示。 */
export function parseSkillsCatalog(json: unknown): MarketItem[] {
	if (!isRecord(json)) return [];
	const out: MarketItem[] = [];
	for (const raw of arr(json.skills)) {
		if (!isRecord(raw)) continue;
		const id = str(raw.id);
		if (!id) continue;
		const desc = str(raw.description) ?? "";
		out.push({
			id,
			section: "official",
			name: { zh: id, en: id },
			description: { zh: desc, en: desc },
			source: { repo: "centfox-skills", ref: "centfox", path: str(raw.path) ?? `skills/${id}` },
			href: `https://github.com/aicentos/centfox-skills/tree/centfox/${str(raw.path) ?? `skills/${id}`}`,
		});
	}
	return out;
}

/** centfox-themes 主题包 plugin.json。 */
export function parseThemePack(json: unknown): MarketItem[] {
	if (!isRecord(json)) return [];
	const id = str(json.id) ?? str(json.name);
	if (!id) return [];
	const desc = str(json.description) ?? "";
	return [
		{
			id,
			section: "themes",
			name: { zh: str(json.displayName) ?? str(json.name) ?? id, en: str(json.displayName) ?? str(json.name) ?? id },
		author: str(json.author),
			description: { zh: desc, en: desc },
			version: str(json.version),
			permissions: [],
			pluginApiVersion: str(json.pluginApiVersion),
			source: { repo: "centfox-themes", ref: "centfox", path: "themes/fox-dusk" },
			href: "https://github.com/aicentos/centfox-themes/tree/centfox/themes/fox-dusk",
		},
	];
}

async function fetchJson(urls: readonly string[]): Promise<unknown> {
	let lastError: unknown;
	for (const url of urls) {
		try {
			const res = await fetch(url);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			return (await res.json()) as unknown;
		} catch (error) {
			lastError = error;
		}
	}
	throw lastError;
}

/** 四源并行拉；失败的分区为 null（页面显示重试），其余照常。 */
export async function loadMarketData(): Promise<MarketData> {
	const [market, plugins, skills, themes] = await Promise.allSettled([
		fetchJson(MARKET_SOURCES.marketplace),
		fetchJson(MARKET_SOURCES.plugins),
		fetchJson(MARKET_SOURCES.skills),
		fetchJson(MARKET_SOURCES.themes),
	]);
	const base: MarketData = { plugins: null, skills: null, mcp: null, bundles: null, official: null, themes: null };
	if (market.status === "fulfilled") Object.assign(base, parseMarketplaceIndex(market.value));
	if (plugins.status === "fulfilled") base.official = parsePluginsCatalog(plugins.value);
	if (skills.status === "fulfilled") {
		const extra = parseSkillsCatalog(skills.value);
		base.skills = [...(base.skills ?? []), ...extra.filter((s) => !base.skills?.some((x) => x.id === s.id))];
	}
	if (themes.status === "fulfilled") base.themes = parseThemePack(themes.value);
	return base;
}
