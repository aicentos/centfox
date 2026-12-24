import { ArrowRight, ArrowUpRight, Blocks, Layers, Palette, Plug, Search, Sparkles, Wrench } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { useLangValue } from "../app/i18n";
import { ExternalLink, Link } from "../app/ui";
import { loadMarketData, marketDetailPath, type MarketData, type MarketItem, type MarketSectionId } from "../lib/marketplace-data";
import "./marketplace.css";

const PREVIEW = 8;

type SectionDef = {
	id: MarketSectionId;
	icon: typeof Blocks;
	title: { zh: string; en: string };
	desc: { zh: string; en: string };
};

const SECTIONS: SectionDef[] = [
	{
		id: "plugins",
		icon: Blocks,
		title: { zh: "插件", en: "Plugins" },
		desc: { zh: "给 Centfox 加面板、工具与渠道，装上就能用。", en: "Panels, tools and channels that plug straight into Centfox." },
	},
	{
		id: "skills",
		icon: Sparkles,
		title: { zh: "Skills", en: "Skills" },
		desc: { zh: "把常用步骤写成 Skill，Agent 照着做，不用每次重讲。", en: "Repeatable know-how the agent follows without re-briefing." },
	},
	{
		id: "mcp",
		icon: Plug,
		title: { zh: "MCP 服务", en: "MCP servers" },
		desc: { zh: "连接已有的外部服务，数据和动作直接进工作台。", en: "Connect existing services; their data and actions land in the workbench." },
	},
	{
		id: "bundles",
		icon: Layers,
		title: { zh: "组合包", en: "Bundles" },
		desc: { zh: "插件、Skill 与 MCP 打成一包，一次装齐一整套能力。", en: "Plugin, Skill and MCP sets installed as one capability." },
	},
	{
		id: "official",
		icon: Wrench,
		title: { zh: "官方可选插件", en: "Official optional plugins" },
		desc: { zh: "Aicentos 官方维护、独立发版，按需安装，含文件预览器。", en: "Maintained by Aicentos, released independently, installed on demand." },
	},
	{
		id: "themes",
		icon: Palette,
		title: { zh: "主题", en: "Themes" },
		desc: { zh: "声明式配色主题，浅色深色一起换，无代码无权限。", en: "Declarative color themes for light and dark — no code, no permissions." },
	},
];

const PUBLISH = [
	{
		title: { zh: "写一个插件", en: "Write a plugin" },
		desc: { zh: "从官方模板开始，Plugin API 与示例都在仓库里。", en: "Start from the official template; API and examples live in the repo." },
		href: "https://github.com/aicentos/centfox-plugins",
	},
	{
		title: { zh: "做一套主题", en: "Make a theme" },
		desc: { zh: "一份 JSON 配色就是一套主题，声明式、无代码。", en: "One JSON palette is a theme — declarative, no code." },
		href: "https://github.com/aicentos/centfox-themes",
	},
	{
		title: { zh: "发布到市场", en: "Publish to the marketplace" },
		desc: { zh: "能力放在自己的 GitHub 仓库，按官方索引格式登记。", en: "Host it in your own GitHub repo and register it in the index format." },
		href: "https://github.com/aicentos/centfox-official-marketplace",
	},
];

function matches(item: MarketItem, query: string): boolean {
	if (!query) return true;
	const hay = [item.id, item.name.zh, item.name.en, item.description.zh, item.description.en, item.author ?? ""]
		.join(" ")
		.toLowerCase();
	return hay.includes(query);
}

function ItemCard({ item, zh }: { item: MarketItem; zh: boolean }) {
	const lang = zh ? "zh" : "en";
	return (
		<li className="market-card">
			<Link to={marketDetailPath(item)} className="market-card__hit">
				<span className="market-card__top">
					<span className="market-card__name">{item.name[lang]}</span>
					{item.version ? <span className="market-card__version">v{item.version}</span> : null}
				</span>
				<span className="market-card__desc">{item.description[lang]}</span>
				<span className="market-card__meta">
					{item.category ? <span>{item.category[lang]}</span> : null}
					{item.author ? <span>{item.author}</span> : null}
					<ArrowUpRight size={13} aria-hidden="true" />
				</span>
			</Link>
		</li>
	);
}

export function MarketplacePage() {
	const { zh } = useLangValue();
	const [data, setData] = useState<MarketData | null>(null);
	const [query, setQuery] = useState("");
	const [expanded, setExpanded] = useState<Partial<Record<MarketSectionId, boolean>>>({});
	const [reload, setReload] = useState(0);

	useEffect(() => {
		let live = true;
		setData(null);
		loadMarketData().then((next) => {
			if (live) setData(next);
		});
		return () => {
			live = false;
		};
	}, [reload]);

	const q = query.trim().toLowerCase();
	const total = useMemo(
		() => (data ? SECTIONS.reduce((sum, s) => sum + (data[s.id]?.length ?? 0), 0) : 0),
		[data],
	);

	return (
		<main className="market">
			<section className="market-hero wrap">
				<p className="market-hero__eyebrow">{zh ? "能力市场" : "Marketplace"}</p>
				<h1>{zh ? "装一次，Centfox 多一项本事" : "Install once, Centfox gains a skill"}</h1>
				<p className="market-hero__sub">
					{zh
						? "插件、Skills、MCP 服务、组合包与主题，不用登录就能逛。条目实时来自官方索引，在客户端的能力市场里一键安装。"
						: "Plugins, Skills, MCP servers, bundles and themes — browse without signing in. Entries load live from the official index; install in one click from the in-app marketplace."}
				</p>
				<label className="market-search">
					<Search size={16} aria-hidden="true" />
					<input
						type="search"
						value={query}
						onChange={(event) => setQuery(event.target.value)}
						placeholder={zh ? "搜索能力、作者或关键词" : "Search capabilities, authors, keywords"}
						aria-label={zh ? "搜索能力" : "Search capabilities"}
					/>
					{data ? (
						<span className="market-search__count">
							{zh ? `共 ${total} 项` : `${total} items`}
						</span>
					) : null}
				</label>
			</section>

			{SECTIONS.map((section) => {
				const items = data?.[section.id];
				const filtered = items?.filter((item) => matches(item, q));
				const showAll = expanded[section.id] || q !== "";
				const visible = filtered?.slice(0, showAll ? undefined : PREVIEW);
				const Icon = section.icon;
				return (
					<section key={section.id} className="market-section wrap" aria-label={section.title[zh ? "zh" : "en"]}>
						<header className="market-section__head">
							<div>
								<h2>
									<Icon size={20} aria-hidden="true" /> {section.title[zh ? "zh" : "en"]}
									{items ? <span className="market-section__count">{items.length}</span> : null}
								</h2>
								<p>{section.desc[zh ? "zh" : "en"]}</p>
							</div>
							{filtered && filtered.length > PREVIEW && !q ? (
								<button
									type="button"
									className="market-section__all"
									onClick={() => setExpanded((prev) => ({ ...prev, [section.id]: !prev[section.id] }))}
								>
									{expanded[section.id] ? (zh ? "收起" : "Show less") : zh ? "看全部" : "View all"}
									<ArrowRight size={14} aria-hidden="true" />
								</button>
							) : null}
						</header>
						{!data ? (
							<p className="market-state">{zh ? "正在拉取官方索引…" : "Loading the official index…"}</p>
						) : items === null ? (
							<p className="market-state">
								{zh ? "这一区的索引没拉下来。" : "This section's index failed to load."}{" "}
								<button type="button" className="market-state__retry" onClick={() => setReload((n) => n + 1)}>
									{zh ? "重试" : "Retry"}
								</button>
							</p>
						) : filtered && filtered.length === 0 ? (
							<p className="market-state">{zh ? "没有匹配的条目。" : "No matching items."}</p>
						) : (
							<ul className="market-grid">
								{visible?.map((item) => <ItemCard key={item.id} item={item} zh={zh} />)}
							</ul>
						)}
					</section>
				);
			})}

			<section className="market-publish wrap">
				<h2>{zh ? "把你的能力也放进来" : "Put your capability here"}</h2>
				<ul className="market-publish__grid">
					{PUBLISH.map((entry) => (
						<li key={entry.href}>
							<ExternalLink href={entry.href} className="market-publish__card">
								<span className="market-publish__title">
									{entry.title[zh ? "zh" : "en"]} <ArrowUpRight size={15} aria-hidden="true" />
								</span>
								<span>{entry.desc[zh ? "zh" : "en"]}</span>
							</ExternalLink>
						</li>
					))}
				</ul>
				<p className="market-publish__note">
					{zh ? "还没有客户端？" : "No client yet?"}{" "}
					<Link to="/download">{zh ? "下载 Centfox" : "Download Centfox"}</Link>
					{zh ? "，装好后在能力市场里安装以上条目。" : " and install any of these from the in-app marketplace."}
				</p>
			</section>
		</main>
	);
}
