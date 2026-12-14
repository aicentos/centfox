import type { CSSProperties } from "react";
import { pauseHandlers, useAutoRotate } from "../app/auto-rotate";
import { Icon, Link, ExternalLink } from "../app/ui";
import { APPSHOT_FACT_ICONS, Glyph, KB_CHIP_ICONS } from "../app/icons";
import { useTr } from "../app/i18n";
import { SiteFooter } from "../app/layout";
import { WorkPreview } from "./work-preview";
import { Journey } from "./home-journey";
import { Ecosystem } from "./home-ecosystem";
import { Faq } from "./home-faq";

export { Ecosystem, Faq };

/* ---------- 数据 ---------- */

/** 服务商图标黑底/白底各备一份，随主题换图，避免深浅主题下出现突兀的黑块或白块。
 *  src 用于深色主题，lightSrc 用于浅色主题；本身是彩色底的只有一份。 */
const PROVIDERS = [
	{ src: "/download/openai.webp", lightSrc: "/download/openai-light.webp", alt: "OpenAI" },
	{ src: "/download/ollama-dark.webp", lightSrc: "/download/ollama.webp", alt: "Ollama" },
	{ src: "/download/kimi.webp", lightSrc: "/download/kimi-light.webp", alt: "Kimi" },
	{ src: "/download/grok.webp", lightSrc: "/download/grok-light.webp", alt: "Grok" },
	{ src: "/download/mistral.webp", alt: "Mistral" },
	{ src: "/download/doubao-dark.webp", lightSrc: "/download/doubao.webp", alt: "豆包" },
	{ src: "/download/minimax.webp", alt: "MiniMax" },
	{ src: "/download/zai.webp", lightSrc: "/download/zai-light.webp", alt: "Z.ai" },
];

function ProviderLogo({ src, lightSrc, alt }: { src: string; lightSrc?: string; alt: string }) {
	if (!lightSrc) return <img src={src} width="26" height="26" alt={alt} loading="lazy" />;
	return (
		<>
			<img className="provider-img provider-img--dark" src={src} width="26" height="26" alt={alt} loading="lazy" />
			<img className="provider-img provider-img--light" src={lightSrc} width="26" height="26" alt={alt} loading="lazy" />
		</>
	);
}

const PROMISES = [
	{
		title: "数据安全",
		desc: "离线运行，或部署在你自己的基础设施中。",
		icon: (
			<>
				<rect x="4" y="10" width="16" height="11" rx="2.4" />
				<path d="M8 10V7a4 4 0 0 1 8 0v3" />
			</>
		),
	},
	{
		title: "模型自由",
		desc: "使用自己的密钥、模型与端点。",
		icon: (
			<>
				<path d="m12 2 9 5-9 5-9-5 9-5Z" />
				<path d="m3 12 9 5 9-5" />
				<path d="m3 17 9 5 9-5" />
			</>
		),
	},
	{
		title: "可扩展平台",
		desc: "插件、技能与 API，面向规模扩展。",
		icon: (
			<>
				<rect x="3" y="3" width="7" height="7" rx="1.6" />
				<rect x="14" y="3" width="7" height="7" rx="1.6" />
				<rect x="3" y="14" width="7" height="7" rx="1.6" />
				<rect x="14" y="14" width="7" height="7" rx="1.6" />
			</>
		),
	},
];

const KB_STEPS = [
	{ id: "put", label: "放入" },
	{ id: "tidy", label: "整理" },
	{ id: "find", label: "找到" },
	{ id: "answer", label: "回答" },
];

/** 六张文件卡：纸页、折角、类型条都是代码画的，不拉位图；倾斜角各不相同，摆得随意才有层次。
 *  lines 是正文每一行的宽度百分比——六张的折行位置各不相同，才像真的写了东西。 */
const DROP_TILES = [
	{ kind: "doc", ext: "DOC", name: "产品规范", tilt: "-6deg", lines: [100, 92, 97, 74, 88, 56] },
	{ kind: "note", ext: "TXT", name: "会议笔记", tilt: "4.5deg", lines: [86, 100, 94, 68, 90] },
	{ kind: "xls", ext: "XLS", name: "价格表", tilt: "-3.5deg", lines: [] },
	{ kind: "csv", ext: "CSV", name: "客户反馈导出", tilt: "7deg", lines: [] },
	{ kind: "pdf", ext: "PDF", name: "研究报告", tilt: "-5deg", lines: [100, 88, 96, 90, 52] },
	{ kind: "md", ext: "MD", name: "支持文档", tilt: "3deg", lines: [64, 100, 92, 100, 70] },
];

const COLLAGE = [
	{ src: "/mascot/laptop.webp", slot: "a" },
	{ src: "/mascot/headphones.webp", slot: "b" },
	{ src: "/mascot/tea.webp", slot: "c" },
	{ src: "/mascot/dumbbell.webp", slot: "d" },
	{ src: "/mascot/sleep.webp", slot: "e" },
];

/* ---------- 首屏 ---------- */

function Hero() {
	const t = useTr();
	return (
		<section className="hero stage">
			<div className="scene" aria-hidden="true" />
			<div className="wrap hero__inner stage__content">
				<div className="hero__copy">
					<Link to="/features" className="hero-release">
						<img src="/banner-rounded.png" alt="" width="18" height="18" />
						Centfox Desktop
						<Icon.Arrow size={13} />
					</Link>
					<h1 className="hero__title">
						<span className="hero__line">
							{t("硬核")}{" "}
							<span className="hero__sel">{t("Harness")}</span>{" "}
							{t("平台，")}
						</span>{" "}
						<span className="hero__line">{t("顺手到不想关。")}</span>
					</h1>
					<p className="hero__sub">
						{t("让 Centfox 在你的电脑上分析数据、整理文档、编写代码。")}
					</p>
					<div className="hero__actions">
						<Link to="/download" className="btn btn--solid btn--lg">
							<Icon.Download />
							<span>{t("下载客户端")}</span>
						</Link>
						<ExternalLink href="https://centfox.aicentos.com/docs" className="link-arrow">
							{t("阅读使用指南")}
							<span>
								<Icon.Arrow size={14} />
							</span>
						</ExternalLink>
					</div>
				</div>
				<div className="appshot" data-section="app">
					<WorkPreview />
					<ul className="appshot__facts reveal">
						{["同一个窗口：会话 / 文件 / 任务 / 面板", "深浅主题随系统切换", "工作区文件保存在本机"].map((label) => (
							<li key={label}>
								<Glyph icon={APPSHOT_FACT_ICONS[label]} size={13} />
								{t(label)}
							</li>
						))}
					</ul>
					<div className="hero__providers">
						<div className="hero__marquee" role="group" aria-label={t("支持的模型服务商")}>
							<div className="hero__marquee-track">
								<ul className="provider-strip">
									{PROVIDERS.map((p) => (
										<li key={p.alt}>
											<ProviderLogo {...p} />
										</li>
									))}
								</ul>
								<ul className="provider-strip" aria-hidden="true">
									{PROVIDERS.map((p) => (
										<li key={`${p.alt}-dup`}>
											<ProviderLogo {...p} alt="" />
										</li>
									))}
								</ul>
							</div>
						</div>
					</div>
				</div>
			</div>
		</section>
	);
}

/* ---------- 隐私承诺 ---------- */

function Privacy() {
	const t = useTr();
	return (
		<section className="signal-band">
			<div className="band band--tight signal-band__inner">
				<div className="wrap privacy">
					<div className="privacy__intro reveal">
						<p className="eyebrow">{t("为掌控而设计")}</p>
						<h2 className="display display--md">
							{t("你的数据。")}
							<br />
							{t("你的隐私。")}
						</h2>
						<p className="lede">{t("Centfox 跑在你指定的环境。连接自己的模型、工具与数据——始终由你掌控。")}</p>
					</div>
					<ul className="promises">
						{PROMISES.map((item, index) => (
							<li className="promise reveal" key={t(item.title)} style={{ "--i": index } as CSSProperties}>
								<span className="promise__ico" aria-hidden="true">
									<svg
										width="18"
										height="18"
										viewBox="0 0 24 24"
										fill="none"
										stroke="currentColor"
										strokeWidth="1.5"
										strokeLinecap="round"
										strokeLinejoin="round"
									>
										{item.icon}
									</svg>
								</span>
								<h3 className="promise__title">{t(item.title)}</h3>
								<p className="promise__desc">{t(item.desc)}</p>
							</li>
						))}
					</ul>
				</div>
			</div>
		</section>
	);
}

/* ---------- Aicentos 接入 ---------- */

const AICENTOS_POINTS = [
	{
		title: "粘贴 Key 即用",
		desc: "在 Centfox 里粘贴你的 Aicentos Key，预置已配好，不用手动填端点与协议细节。",
		icon: (
			<>
				<circle cx="8" cy="15" r="4.5" />
				<path d="m11.2 11.8 8.3-8.3" />
				<path d="m16 7 3 3" />
			</>
		),
	},
	{
		title: "双协议接入",
		desc: "Claude 格式走 https://aicentos.com，OpenAI 格式走 https://aicentos.com/v1，同一把 Key 两种格式都能用。",
		icon: (
			<>
				<path d="M8 7h11l-3-3" />
				<path d="M16 17H5l3 3" />
			</>
		),
	},
	{
		title: "自动拉取模型",
		desc: "连接后自动拉取 Aicentos 可用模型列表，选好模型就能开始，不用逐个手填模型名。",
		icon: (
			<>
				<path d="M12 3v10" />
				<path d="m7.5 9.5 4.5 4.5 4.5-4.5" />
				<path d="M4 19h16" />
			</>
		),
	},
];

function AicentosAccess() {
	const t = useTr();
	return (
		<section className="band band--tight" data-section="aicentos">
			<div className="wrap">
				<div className="section-head reveal">
					<p className="eyebrow">{t("Aicentos 接入")}</p>
					<h2 className="display display--md">{t("粘贴 Aicentos Key，即刻开工。")}</h2>
					<p className="lede">
						{t("Centfox 内置 Aicentos 双协议预置：粘贴 Key 即用，模型自动拉取；也可以继续连接你自己的模型与端点。")}
					</p>
				</div>
				<ul className="promises">
					{AICENTOS_POINTS.map((item, index) => (
						<li className="promise reveal" key={t(item.title)} style={{ "--i": index } as CSSProperties}>
							<span className="promise__ico" aria-hidden="true">
								<svg
									width="18"
									height="18"
									viewBox="0 0 24 24"
									fill="none"
									stroke="currentColor"
									strokeWidth="1.5"
									strokeLinecap="round"
									strokeLinejoin="round"
								>
									{item.icon}
								</svg>
							</span>
							<h3 className="promise__title">{t(item.title)}</h3>
							<p className="promise__desc">{t(item.desc)}</p>
						</li>
					))}
				</ul>
			</div>
		</section>
	);
}

/* ---------- 知识库 ---------- */

function KnowledgePanel({ id }: { id: string }) {
	const t = useTr();
	if (id === "put") {
		return (
			<>
				<div className="kb-panel__head">
					<span className="kb-panel__num">01</span>
					<span className="kb-panel__title">{t("放入")}</span>
					<p className="kb-panel__desc">{t("PDF、笔记、表格、导出文件都可以原样加入，不必先整理好文件夹。")}</p>
				</div>
				<div className="drop-zone">
					<p className="drop-zone__label">{t("你的文件")}</p>
					<div className="drop-grid">
						{DROP_TILES.map(({ kind, ext, name, tilt, lines }) => (
							<span
								className={`drop-tile drop-tile--${kind}`}
								key={kind}
								style={{ "--tilt": tilt } as CSSProperties}
							>
								<span className="drop-tile__sheet" aria-hidden="true">
									<span className="drop-tile__ext">{ext}</span>
									{kind === "xls" || kind === "csv" ? (
										<span className="drop-tile__table">
											{Array.from({ length: 5 }, (_, row) => (
												<span className="drop-tile__tr" key={row}>
													{Array.from({ length: 3 }, (__, col) => (
														<span className="drop-tile__td" key={col} />
													))}
												</span>
											))}
										</span>
									) : (
										<span className="drop-tile__text">
											<span className="drop-tile__heading" />
											{lines.map((width, i) => (
												<span className="drop-tile__line" key={i} style={{ width: `${width}%` }} />
											))}
										</span>
									)}
								</span>
								<span className="drop-tile__name">{t(name)}</span>
							</span>
						))}
					</div>
					<p className="drop-zone__hint">{t("… 你平时收集的都可以")}</p>
				</div>
			</>
		);
	}

	if (id === "tidy") {
		return (
			<>
				<div className="kb-panel__head">
					<span className="kb-panel__num">02</span>
					<span className="kb-panel__title">{t("整理")}</span>
					<p className="kb-panel__desc">{t("Centfox 读懂每一份材料，写成一篇篇好读的笔记——有标题、有主题，以后随时能打开。")}</p>
				</div>
				<div className="note-list">
					{[
						["数据留存策略", "制度"],
						["架构总览", "架构"],
						["安全常见问题", "安全"],
						["发布流程与检查项", "流程"],
					].map(([title, tag], index) => (
						<div className="note-row" key={title} style={{ "--i": index } as CSSProperties}>
							<span className="note-row__title">{t(title)}</span>
							<span className="note-row__tag">{tag}</span>
						</div>
					))}
				</div>
			</>
		);
	}

	if (id === "find") {
		return (
			<>
				<div className="kb-panel__head">
					<span className="kb-panel__num">03</span>
					<span className="kb-panel__title">{t("找到")}</span>
					<p className="kb-panel__desc">{t("按标签、按索引，或顺着相关笔记进入——该看的上下文就在手边。")}</p>
				</div>
				<div className="search-mock">
					<span className="search-mock__input">{t("查找留存与安全相关的笔记")}</span>
					<div className="search-mock__meta">
						<span>{t("标签 · 数据留存策略")}</span>
						<span>{t("索引 · 架构总览")}</span>
						<span>{t("相关 · 安全常见问题")}</span>
					</div>
				</div>
			</>
		);
	}

	return (
		<>
			<div className="kb-panel__head">
				<span className="kb-panel__num">04</span>
				<span className="kb-panel__title">{t("回答")}</span>
				<p className="kb-panel__desc">{t("智能体基于整理好的笔记作答——并附上你能打开核对的来源。")}</p>
			</div>
			<div className="answer-mock">
				<div className="answer-mock__who">
					<img src="/mascot/icon.webp" width="18" height="18" alt="" />
					<span>Centfox</span>
				</div>
				<p className="answer-mock__text">
					{t("根据你的知识库：数据默认保留 30 天，生产日志有更严格的规则。访问遵循安全常见问题中的约定——不会超出你设定的策略边界。")}
				</p>
				<div className="answer-mock__sources">
					<span className="answer-mock__label">{t("参考来源")}</span>
					<span>{t("数据留存策略")}</span>
					<span>{t("架构总览")}</span>
					<span>{t("安全常见问题")}</span>
				</div>
			</div>
		</>
	);
}

const KB_FILES = [
	["PDF", "产品简版.pdf", "PDF · 3.2 MB"],
	["DOC", "工程笔记", "Word · 12 页"],
	["CSV", "客户反馈.csv", "CSV · 8.4 MB"],
	["MD", "支持文档", "Markdown · 自建"],
	["PDF", "研究报告.pdf", "PDF · 11 MB"],
];

export function Knowledge() {
	const t = useTr();
	// 四个步骤自己往下走：静态截图看不出「放进去→自己整理好」是一条链
	const tabs = useAutoRotate(KB_STEPS.length, 5200);
	const current = KB_STEPS[tabs.index] ?? KB_STEPS[0];


	return (
		<section className="band" data-section="knowledge">
			<div className="wrap">
				<div className="kb__head">
					<div className="reveal">
						<p className="eyebrow">{t("Centfox 知识库")}</p>
						<h2 className="display display--md kb__title">
							{t("你已有的资料，")}
							<br />
							{t("变成可长期")}
							<br />
							{t("使用的知识。")}
						</h2>
						<p className="lede">
							{t("把文档原样放进来即可。Centfox 会整理成条理清楚、互相关联的知识库，智能体真正用得上——你加得越多，它越得力。")}
						</p>
						<ul className="kb__chips">
							{["资料在你这边", "来源可追溯", "越用越厚"].map((label) => (
								<li key={label}>
									<Glyph icon={KB_CHIP_ICONS[label]} size={12} />
								{t(label)}
								</li>
							))}
						</ul>
					</div>
					<div className="kb__aside reveal">
						<div className="kb-card" aria-hidden="true">
							<p className="kb-card__label">{t("你手头的文件")}</p>
							<ul className="kb-card__list">
								{KB_FILES.map(([kind, name, meta]) => (
									<li className="kb-card__row" key={name}>
										<span className={`kb-card__ico kb-card__ico--${kind.toLowerCase()}`}>{kind}</span>
										<span className="kb-card__text">
											<span className="kb-card__name">{t(name)}</span>
											<span className="kb-card__meta">{t(meta)}</span>
										</span>
									</li>
								))}
							</ul>
						</div>
						<figure className="kb__mascot">
							<img src="/mascot/laptop.webp" width="560" height="560" alt="" loading="lazy" decoding="async" />
						</figure>
					</div>
				</div>

				<div className="kb__body">
					<div className="kb-tabs" role="tablist" aria-label={t("知识库流程")} {...pauseHandlers(tabs)}>
						{KB_STEPS.map((step, index) => (
							<button
								key={step.id}
								id={`kb-tab-${step.id}`}
								className={index === tabs.index ? "kb-tab is-active" : "kb-tab"}
								type="button"
								role="tab"
								aria-selected={index === tabs.index}
								aria-controls="kb-panel"
								onClick={() => tabs.setIndex(index)}
							>
								<span className="kb-tab__num">{`0${index + 1}`}</span>
								<span className="kb-tab__label">{t(step.label)}</span>
								{index === tabs.index && tabs.playing ? (
									<span
										className="kb-tab__bar"
										key={`${step.id}-${tabs.index}`}
										aria-hidden="true"
										style={{ animationDuration: `${tabs.dwell}ms` }}
									/>
								) : null}
							</button>
						))}
					</div>

					<div
						className="kb-panels"
						id="kb-panel"
						role="tabpanel"
						aria-labelledby={`kb-tab-${current.id}`}
					>
						<div className="kb-panel is-active" key={current.id}>
							<KnowledgePanel id={current.id} />
						</div>
					</div>
				</div>

				<p className="kb__note reveal">
					{t("知识始终在你这边")}
					<span aria-hidden="true">·</span>
					{t("永不用于训练模型")}
					<span aria-hidden="true">·</span>
					{t("整理过程你随时能看见")}
				</p>
			</div>
		</section>
	);
}

/* ---------- 收尾 ---------- */

function Closing() {
	const t = useTr();
	return (
		<section className="close-band close-band--art stage" data-section="closing">
			<div className="scene scene--fade-top" aria-hidden="true" />
			<div className="wrap close-band__inner close-band__inner--split stage__content">
				<div className="close-copy reveal">
					<h2 className="display display--md">{t("你好，我叫小狐狸。")}</h2>
					<p className="lede">
						{t("下次打开项目时，试着问我「这周改了什么？」我可以把零散的改动整理成一份周报。")}
					</p>
					<div className="close-actions">
						<Link to="/download" className="btn btn--solid btn--lg">
							<Icon.Download />
							<span>{t("下载客户端")}</span>
						</Link>
						<ExternalLink href="https://centfox.aicentos.com/docs" className="link-arrow">
							{t("阅读使用指南")}
							<span>
								<Icon.Arrow size={14} />
							</span>
						</ExternalLink>
					</div>
				</div>

				<ul className="collage" aria-hidden="true">
					{COLLAGE.map((frame) => (
						<li className={`collage__frame collage__frame--${frame.slot}`} key={frame.slot}>
							<img src={frame.src} width="520" height="520" alt="" decoding="async" />
						</li>
					))}
				</ul>
			</div>

			<SiteFooter />
		</section>
	);
}

export function HomePage() {
	return (
		<>
			<Hero />
			<Privacy />
			<AicentosAccess />
			<Journey />
			<Ecosystem />
			<Knowledge />
			<Faq />
			<Closing />
		</>
	);
}
