import { ArrowLeft, ArrowUpRight, Check, Download, ShieldAlert, Wrench, X } from "lucide-react";
import { useEffect, useState } from "react";

import { useLangValue } from "../app/i18n";
import { ExternalLink, Link } from "../app/ui";
import {
	loadMarketData,
	marketInstallLink,
	type MarketItem,
	type MarketSectionId,
} from "../lib/marketplace-data";
import { detailColumns, permissionBadges } from "../lib/marketplace-permissions";
import "./marketplace.css";

const SECTION_LABEL: Record<MarketSectionId, { zh: string; en: string }> = {
	plugins: { zh: "插件", en: "Plugin" },
	skills: { zh: "Skill", en: "Skill" },
	mcp: { zh: "MCP 服务", en: "MCP server" },
	bundles: { zh: "组合包", en: "Bundle" },
	official: { zh: "官方可选插件", en: "Official optional plugin" },
	themes: { zh: "主题", en: "Theme" },
};

export function MarketplaceDetailPage({ section, id }: { section: MarketSectionId; id: string }) {
	const { zh } = useLangValue();
	const lang = zh ? "zh" : "en";
	const [item, setItem] = useState<MarketItem | null | undefined>(undefined);
	const [reload, setReload] = useState(0);

	useEffect(() => {
		let live = true;
		setItem(undefined);
		loadMarketData().then((data) => {
			if (!live) return;
			setItem(data[section]?.find((entry) => entry.id === id) ?? null);
		});
		return () => {
			live = false;
		};
	}, [section, id, reload]);

	if (item === undefined) {
		return (
			<main className="market wrap">
				<p className="market-state">{zh ? "正在拉取官方索引…" : "Loading the official index…"}</p>
			</main>
		);
	}
	if (item === null) {
		return (
			<main className="market wrap">
				<p className="market-state">
					{zh ? "索引里没有这个条目，可能已下架或链接写错了。" : "This item is not in the index — it may have been removed, or the link is wrong."}{" "}
					<button type="button" className="market-state__retry" onClick={() => setReload((n) => n + 1)}>
						{zh ? "重试" : "Retry"}
					</button>
				</p>
				<p>
					<Link to="/marketplace">{zh ? "← 回能力市场" : "← Back to the marketplace"}</Link>
				</p>
			</main>
		);
	}

	const badges = permissionBadges(item.permissions);
	const columns = detailColumns(item);
	const tags = item.tags?.[lang] ?? [];

	return (
		<main className="market wrap">
			<p className="market-detail__back">
				<Link to="/marketplace">
					<ArrowLeft size={14} aria-hidden="true" /> {zh ? "能力市场" : "Marketplace"}
				</Link>
			</p>
			<header className="market-detail__head">
				<div>
					<p className="market-hero__eyebrow">
						{SECTION_LABEL[item.section][lang]}
						{item.category ? ` · ${item.category[lang]}` : ""}
					</p>
					<h1>{item.name[lang]}</h1>
					<p className="market-hero__sub">{item.description[lang]}</p>
					<p className="market-detail__meta">
						{item.version ? <span>v{item.version}</span> : null}
						{item.author ? <span>{item.author}</span> : null}
						{item.license ? <span>{item.license}</span> : null}
						{item.minAppVersion ? <span>Centfox ≥ {item.minAppVersion}</span> : null}
					</p>
					{badges.length ? (
						<ul className="market-badges" aria-label={zh ? "声明权限" : "Declared permissions"}>
							{badges.map((badge) => (
								<li key={badge.permission} className={badge.sensitive ? "market-badge is-sensitive" : "market-badge"}>
									{badge.sensitive ? <ShieldAlert size={12} aria-hidden="true" /> : null}
									{badge.label[lang]}
								</li>
							))}
						</ul>
					) : null}
					{tags.length ? <p className="market-detail__tags">{tags.map((tag) => `#${tag}`).join(" ")}</p> : null}
				</div>
				<div className="market-detail__install">
					<a className="market-install" href={marketInstallLink(item)}>
						<Download size={16} aria-hidden="true" />
						{zh ? "在 Centfox 中安装" : "Install in Centfox"}
					</a>
					<p>
						{zh
							? "唤起已安装的客户端打开这个条目，权限确认与安装都在客户端里完成。"
							: "Opens this item in the installed app; permission confirmation and install happen there."}
					</p>
					<p>
						{zh ? "还没有客户端？" : "No client yet?"}{" "}
						<Link to="/download">{zh ? "先下载 Centfox" : "Download Centfox first"}</Link>
						{zh ? "，装好再回来点安装。" : ", then come back and install."}
					</p>
					<p>
						<ExternalLink href={item.href}>
							{zh ? "查看源码与版本" : "Source and versions"} <ArrowUpRight size={13} aria-hidden="true" />
						</ExternalLink>
					</p>
				</div>
			</header>

			<section className="market-columns">
				<div className="market-column">
					<h2>
						<Check size={16} aria-hidden="true" /> {zh ? "能做什么" : "What it can do"}
					</h2>
					<ul>
						{columns.can[lang].map((line) => (
							<li key={line}>{line}</li>
						))}
					</ul>
				</div>
				<div className="market-column">
					<h2>
						<X size={16} aria-hidden="true" /> {zh ? "不会" : "What it won't do"}
					</h2>
					<ul>
						{columns.wont[lang].map((line) => (
							<li key={line}>{line}</li>
						))}
					</ul>
				</div>
				<div className="market-column">
					<h2>
						<Wrench size={16} aria-hidden="true" /> {zh ? "要你准备" : "What you need"}
					</h2>
					<ul>
						{columns.prepare[lang].map((line) => (
							<li key={line}>{line}</li>
						))}
					</ul>
				</div>
			</section>
		</main>
	);
}
