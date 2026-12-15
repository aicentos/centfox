import type { CSSProperties, RefObject } from "react";
import { useEffect, useRef, useState } from "react";
import { pauseHandlers, useAutoRotate } from "../app/auto-rotate";
import { Glyph, HUB_NODE_ICONS, TOOL_STACK_ICONS, TRUST_ICONS } from "../app/icons";
import { useTr } from "../app/i18n";
import "./home-ecosystem.css";

/* 首页技能与插件生态区块：数据、组件与专属样式（home-ecosystem.css）放在一起，
 * 单独修改不必翻 home.tsx。演示面板作用域墨水与 code-lines 与其他页共享，仍在全局 style.css。 */

const PLUGINS = [
	{ src: "/plugins/centfox-ui-design.png", alt: "Centfox UI Design" },
	{ src: "/plugins/content-creation.png", alt: "内容创作" },
	{ src: "/plugins/browser.png", alt: "浏览器操作" },
	{ src: "/plugins/chart-renderer.png", alt: "图表渲染" },
	{ src: "/plugins/image-gen.png", alt: "图像生成" },
	{ src: "/plugins/office-viewer.png", alt: "Office 查看器" },
	{ src: "/plugins/media-viewer.png", alt: "媒体查看器" },
	{ src: "/plugins/svg-viewer.png", alt: "SVG Viewer" },
	{ src: "/plugins/data-viewer.png", alt: "数据查看器" },
	{ src: "/plugins/git.png", alt: "Git" },
	{ src: "/plugins/plugin-workbench.png", alt: "制作插件" },
	{ src: "/plugins/centfox-actions.png", alt: "Centfox Actions" },
];

const SKILL_LINES = [
	"---",
	"name: market-analyst",
	"description: >",
	"  Analyze market trends and",
	"  summarize insights for the team.",
	"---",
	"",
	"# Market Analyst",
	"",
	"## When to use",
	"- Research competitors",
	"- Summarize pricing signals",
	"- Compare release notes",
	"",
	"## Steps",
	"1. Gather sources",
	"2. Extract key metrics",
	"3. Cluster themes",
	"4. Write a short brief",
	"5. Share with the team",
];

/* ---------- 技能与插件生态 ---------- */

const SKILL_NODES = [
	["research", "研究", "网页检索、分析与摘要"],
	["data", "数据智能", "查询、可视化与洞察提取"],
	["auto", "自动化", "工作流、调度与动作执行"],
];

const PLUGIN_NODES = [
	["official", "内置插件", "核心插件随应用预装"],
	["community", "官方可选插件", "centfox-plugins · 按需安装"],
	["custom", "社区与自定义", "市场安装，或用 SDK 自己构建"],
];

type HubView = { w: number; h: number; paths: string[] };

/** 六条连线的兜底：左三接技能、右三接插件，顺序与左右节点一一对应。
 *  只在拿到实测几何之前用——挂载后会由 `measureHub` 按真实盒模型重算。 */
const HUB_LINKS = [
	"M214 118C340 118 372 210 380 262",
	"M214 268C310 268 350 268 380 268",
	"M214 418C340 418 372 326 380 274",
	"M546 118C420 118 388 210 380 262",
	"M546 268C450 268 410 268 380 268",
	"M546 418C420 418 388 326 380 274",
];

const HUB_FALLBACK: HubView = { w: 760, h: 560, paths: HUB_LINKS };


const round1 = (value: number) => Math.round(value * 10) / 10;

/** 用真实盒模型算六条三次贝塞尔：从节点靠中心的那条边出发，水平切进中心圆环。
 *  写死坐标对不上卡片边缘——`preserveAspectRatio="none"` 会把 760×560 的
 *  viewBox 非等比拉伸到实际宽度，横向偏移随视口变化，任何常数都会错开。 */
function measureHub(host: HTMLElement): HubView | null {
	const ring = host.querySelector<HTMLElement>(".hub-core__ring");
	const nodes = [...host.querySelectorAll<HTMLElement>(".hub-node")];
	if (!ring || nodes.length !== HUB_LINKS.length) return null;
	const box = host.getBoundingClientRect();
	if (box.width < 2 || box.height < 2) return null;
	const core = ring.getBoundingClientRect();
	const cx = core.left - box.left + core.width / 2;
	const cy = core.top - box.top + core.height / 2;
	const radius = Math.min(core.width, core.height) / 2;
	const paths = nodes.map((node) => {
		const rect = node.getBoundingClientRect();
		const right = rect.left - box.left + rect.width;
		const fromLeft = right <= cx;
		const x0 = fromLeft ? right : rect.left - box.left;
		const y0 = rect.top - box.top + rect.height / 2;
		const x1 = cx + (fromLeft ? -radius : radius);
		const y1 = cy;
		const bend = (x1 - x0) * 0.52;
		return `M${round1(x0)} ${round1(y0)}C${round1(x0 + bend)} ${round1(y0)} ${round1(x1 - bend)} ${round1(y1)} ${round1(x1)} ${round1(y1)}`;
	});
	return { w: round1(box.width), h: round1(box.height), paths };
}

/** 几何跟着容器走：字体回流、窗口缩放、侧边栏收放都会让节点换位置。 */
function useHubView(hostRef: RefObject<HTMLDivElement | null>): HubView {
	const [view, setView] = useState<HubView>(HUB_FALLBACK);
	useEffect(() => {
		const host = hostRef.current;
		if (!host) return;
		const sync = () => {
			const next = measureHub(host);
			if (next) setView(next);
		};
		sync();
		if (typeof ResizeObserver === "undefined") return;
		const observer = new ResizeObserver(sync);
		observer.observe(host);
		for (const el of host.querySelectorAll(".hub-node, .hub-core__ring")) observer.observe(el);
		return () => observer.disconnect();
	}, [hostRef]);
	return view;
}

export function Ecosystem() {
	const t = useTr();
	// 六个节点轮流亮起：连线跟着通电，静态的「接线图」才看得出「可扩展」在发生
	const hub = useAutoRotate(HUB_LINKS.length, 2400);
	const live = hub.index;
	const hubRef = useRef<HTMLDivElement>(null);
	const view = useHubView(hubRef);

	return (
		<section className="band" data-section="ecosystem">
			<div className="wrap">
				<div className="eco">
					<div className="eco__intro reveal">
						<p className="eyebrow">{t("技能与插件生态")}</p>
						<h2 className="display display--md eco__title">
							{t("天生可扩展。")}
							<br />
							{t("边界由你定义。")}
						</h2>
						<p className="lede">{t("Centfox 与你一起成长。构建自定义技能，用插件扩展能力，并连接你依赖的工具。")}</p>
					</div>

					<div className="eco__hub reveal" ref={hubRef} aria-hidden="true" {...pauseHandlers(hub)}>
						<svg
							className="orbit__links"
							viewBox={`0 0 ${view.w} ${view.h}`}
							preserveAspectRatio="none"
						>
							{view.paths.map((d, index) => (
								<g className={index === live ? "orbit__link is-live" : "orbit__link"} key={index}>
									<path className="orbit__wire" d={d} pathLength={100} />
									<path className="orbit__spark" d={d} pathLength={100} />
								</g>
							))}
						</svg>

						<ul className="hub-col hub-col--left">
							{SKILL_NODES.map(([kind, name, desc], index) => (
								<li
									className={index === live ? `hub-node hub-node--${kind} is-live` : `hub-node hub-node--${kind}`}
									key={name}
								>
									<span className="hub-node__ico">
										<Glyph icon={HUB_NODE_ICONS[kind]} size={14} />
									</span>
									<span className="hub-node__text">
										<span className="hub-node__name">{t(name)}</span>
										<span className="hub-node__desc">{t(desc)}</span>
									</span>
								</li>
							))}
						</ul>

						<div className="hub-core">
							<span className="hub-core__ring">
								<img src="/mascot/icon.webp" width="132" height="132" alt="" />
							</span>
							<span className="hub-core__note">{t("安全 · 私有 · 属于你")}</span>
						</div>

						<ul className="hub-col hub-col--right">
							{PLUGIN_NODES.map(([kind, name, desc], index) => (
								<li
									className={
										index + SKILL_NODES.length === live
											? `hub-node hub-node--${kind} is-live`
											: `hub-node hub-node--${kind}`
									}
									key={name}
								>
									<span className="hub-node__ico">
										<Glyph icon={HUB_NODE_ICONS[kind]} size={14} />
									</span>
									<span className="hub-node__text">
										<span className="hub-node__name">{t(name)}</span>
										<span className="hub-node__desc">{t(desc)}</span>
									</span>
								</li>
							))}
						</ul>
					</div>
				</div>

				<div className="eco-tools reveal">
					<p className="eco-tools__label">{t("连接工具")}</p>
					<ul className="eco-tools__list">
						{PLUGINS.map((plugin) => (
							<li key={plugin.alt}>
								<img src={plugin.src} width="22" height="22" alt={plugin.alt} loading="lazy" />
							</li>
						))}
					</ul>
				</div>

				<div className="eco-rail reveal">
					<article className="rail-panel">
						<div className="rail-panel__head">
							<span className="rail-panel__ico" aria-hidden="true">
								<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
									<rect x="3" y="3" width="18" height="18" rx="4" />
									<path d="M8 12h8" />
									<path d="M12 8v8" />
								</svg>
							</span>
							<span className="rail-panel__num">01</span>
						</div>
						<h3 className="rail-panel__title">{t("构建技能")}</h3>
						<p className="rail-panel__desc">{t("按业务领域打造定制能力。")}</p>
						<div className="rail-scene">
							<div className="rail-scene__bar">
								<span className="window__dots">
									<i />
									<i />
									<i />
								</span>
								<span className="rail-scene__file">SKILL.md</span>
								<span className="rail-scene__chip">{t("已加载")}</span>
							</div>
							<ol className="code-lines">
								{SKILL_LINES.slice(0, 4).map((line, index) => (
									<li key={line} style={{ "--i": index } as CSSProperties}>
										{line}
									</li>
								))}
							</ol>
						</div>
					</article>

					<article className="rail-panel">
						<div className="rail-panel__head">
							<span className="rail-panel__ico" aria-hidden="true">
								<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
									<rect x="3" y="3" width="7.5" height="7.5" rx="2" />
									<rect x="13.5" y="3" width="7.5" height="7.5" rx="2" />
									<rect x="3" y="13.5" width="7.5" height="7.5" rx="2" />
									<rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2" />
								</svg>
							</span>
							<span className="rail-panel__num">02</span>
						</div>
						<h3 className="rail-panel__title">{t("用插件扩展")}</h3>
						<p className="rail-panel__desc">{t("官方可选插件按需安装，也能从能力市场选社区扩展。")}</p>
						<div className="rail-scene">
							<ul className="rail-install" aria-hidden="true">
								{["Git", "浏览器", "图表"].map((label, index) => (
									<li key={label} style={{ "--i": index } as CSSProperties}>
										<span className="rail-install__ico">
											<Glyph icon={TOOL_STACK_ICONS[label]} size={11} />
										</span>
										<span className="rail-install__name">{t(label)}</span>
										<span className="rail-install__btn">
											<span className="rail-install__fill" />
											<span className="rail-install__label">{t("安装")}</span>
											<span className="rail-install__done">{t("已安装")}</span>
										</span>
									</li>
								))}
							</ul>
						</div>
					</article>

					<article className="rail-panel">
						<div className="rail-panel__head">
							<span className="rail-panel__ico" aria-hidden="true">
								<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
									<circle cx="12" cy="12" r="9" />
									<path d="M3 12h18" />
									<path d="M12 3a15 15 0 0 1 0 18a15 15 0 0 1 0-18" />
								</svg>
							</span>
							<span className="rail-panel__num">03</span>
						</div>
						<h3 className="rail-panel__title">{t("连接工具")}</h3>
						<p className="rail-panel__desc">{t("把数据、应用与服务汇入同一工作区。")}</p>
						<div className="rail-scene">
							{/* 走线用 DOM 画：主干 flex:1 撑满，母线居中，三根短柱与胶囊共用三列网格，
							    横坐标由网格保证；SVG 非等比拉伸时支路会整根消失。 */}
							<div className="rail-graph" aria-hidden="true">
								<span className="rail-graph__hub">
									<img src="/mascot/icon.webp" width="22" height="22" alt="" />
								</span>
								<span className="rail-graph__trunk">
									<span className="rail-graph__spark" />
								</span>
								<span className="rail-graph__bus" />
								<span className="rail-graph__drops">
									{[0, 1, 2].map((index) => (
										<span className="rail-graph__drop" key={index}>
											<span
												className="rail-graph__spark"
												style={{ "--i": index + 1 } as CSSProperties}
											/>
										</span>
									))}
								</span>
								<ul className="rail-graph__chips">
									{["MCP", "数据库", "内部系统"].map((label) => (
										<li key={label}>
											<Glyph icon={TOOL_STACK_ICONS[label]} size={10} />
											{t(label)}
										</li>
									))}
								</ul>
							</div>
						</div>
					</article>
				</div>

				<ul className="trust-strip reveal">
					{["默认隐私，数据与扩展由你掌控。", "开放标准，设计灵活。", "为规模而建。"].map((text, index) => (
						<li key={text}>
							<Glyph icon={TRUST_ICONS[index]} size={14} />
							{t(text)}
						</li>
					))}
				</ul>
			</div>
		</section>
	);
}
