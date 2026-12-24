import { Icon, Link, ExternalLink } from "../app/ui";
import { type LocalizedText, useLang } from "../app/lang";
import "./pricing.css";

/* 定价与边界页：把「客户端免费、模型按量、Key 在本地、不用 Aicentos 也能用」
 * 一页讲清。文案只写已实测的机制（遥测硬关、云账号禁用、双协议预置、
 * 任意服务商可加、导入不覆盖），不写价格数字——模型价格以 aicentos.com 为准。 */

type Card = { title: LocalizedText; price: LocalizedText; points: LocalizedText[] };

const CARDS: Card[] = [
	{
		title: { zh: "Centfox 客户端", en: "Centfox client" },
		price: { zh: "免费", en: "Free" },
		points: [
			{ zh: "macOS、Windows、Linux 全功能，免账号登录", en: "Full-featured on macOS, Windows and Linux, no account needed" },
			{ zh: "遥测硬关，没有崩溃上报", en: "Telemetry hard-off, no crash reporting" },
			{ zh: "会话、工作区与知识库保存在本机", en: "Sessions, workspaces and knowledge base stay on your machine" },
			{ zh: "插件、Skills 与 MCP 按需安装，装不装由你决定", en: "Plugins, Skills and MCP install on demand — your call" },
		],
	},
	{
		title: { zh: "Aicentos 模型", en: "Aicentos models" },
		price: { zh: "按量计费", en: "Pay by usage" },
		points: [
			{ zh: "一把 Key 双协议：Claude 格式 https://aicentos.com，OpenAI 格式 https://aicentos.com/v1", en: "One key, both protocols: Claude format at https://aicentos.com, OpenAI format at https://aicentos.com/v1" },
			{ zh: "预置已配好，粘贴 Key 后模型自动拉取", en: "Presets preconfigured; models load automatically after you paste the key" },
			{ zh: "用量与价格以 aicentos.com 控制台为准", en: "Usage and prices follow your aicentos.com console" },
			{ zh: "导入 Key 总是新增条目，不覆盖已有配置", en: "Key import always adds a new entry, never overwrites existing config" },
		],
	},
	{
		title: { zh: "你自己的模型", en: "Your own models" },
		price: { zh: "不用 Aicentos 也行", en: "Aicentos optional" },
		points: [
			{ zh: "任意服务商与端点都能加，自己的 Key、自己的账单", en: "Add any provider or endpoint with your own key and billing" },
			{ zh: "本地模型同样可以连接", en: "Local models connect too" },
			{ zh: "Centfox 不经手你的 Key，也不抽模型分成", en: "Centfox never handles your key or takes a cut of model usage" },
			{ zh: "会话可导出 Markdown / JSON，随时搬走", en: "Export sessions as Markdown / JSON and leave anytime" },
		],
	},
];

type Row = { label: LocalizedText; value: LocalizedText };

const BOUNDARIES: Row[] = [
	{
		label: { zh: "收费", en: "What costs money" },
		value: {
			zh: "只有模型用量。用 Aicentos 就按 Aicentos 额度扣，用自己的服务商就付给服务商。客户端本身不收费、没有订阅档位。",
			en: "Only model usage. Aicentos usage draws on your Aicentos balance; your own provider bills you directly. The client itself is free, with no subscription tiers.",
		},
	},
	{
		label: { zh: "账号", en: "Accounts" },
		value: {
			zh: "客户端免账号、免登录，全部功能可用。Aicentos 账号只用来拿 Key 和看用量。",
			en: "The client needs no account or sign-in; every feature works. An Aicentos account only provides your key and usage view.",
		},
	},
	{
		label: { zh: "Key 在哪", en: "Where your key lives" },
		value: {
			zh: "保存在本机，密钥进系统钥匙串。请求从你的电脑直连你配置的服务商，不经 Centfox 服务器转发。",
			en: "On your machine, with secrets in the system keychain. Requests go from your computer straight to the provider you configured — no Centfox relay in between.",
		},
	},
	{
		label: { zh: "数据去哪", en: "Where data goes" },
		value: {
			zh: "工作区、会话与文件在本机。使用在线模型时，提示词与任务所需的文件内容会发送给该模型服务；本地文件默认本地处理，不擅自上传第三方。",
			en: "Workspaces, sessions and files stay local. With online models, prompts and task-relevant file contents go to that model service; local files are processed locally by default, never uploaded to third parties unprompted.",
		},
	},
	{
		label: { zh: "遥测", en: "Telemetry" },
		value: {
			zh: "硬关。没有使用统计、没有崩溃上报；出站请求只发生在你配置的服务商与插件上，更新检查除外。",
			en: "Hard-off. No usage analytics, no crash reports; outbound requests only go to providers and plugins you configured, plus update checks.",
		},
	},
	{
		label: { zh: "锁定", en: "Lock-in" },
		value: {
			zh: "不锁定。任意服务商可接入；旧会话能从 Claude Code、Codex、Gemini、OpenCode、OpenClaw 导入，Centfox 会话也能导出搬走。",
			en: "None. Connect any provider; import old sessions from Claude Code, Codex, Gemini, OpenCode and OpenClaw, and export Centfox sessions to take elsewhere.",
		},
	},
	{
		label: { zh: "更新", en: "Updates" },
		value: {
			zh: "启动时与每两小时检查更新，设置里也能手动检查；更新中心汇总客户端与官方插件更新，插件可回滚到历史版本。",
			en: "Checked on launch and every two hours, or manually in Settings; the Update Center covers client and official plugins, with plugin rollback to earlier versions.",
		},
	},
	{
		label: { zh: "签名", en: "Code signing" },
		value: {
			zh: "构建目前未签名，首次打开系统会提示。请只从本站下载页或 GitHub Releases 安装，并核对版本号。",
			en: "Builds are not yet code-signed, so the OS will warn on first launch. Install only from this site's download page or GitHub Releases, and check the version.",
		},
	},
];

export function PricingPage() {
	const { lang } = useLang();
	const zh = lang === "zh";
	const t = (text: LocalizedText) => (zh ? text.zh : text.en);

	return (
		<>
			<section className="pricing-hero">
				<div className="hero__grid" aria-hidden="true" />
				<div className="page-hero__glow" aria-hidden="true" />
				<div className="wrap pricing-hero__inner">
					<p className="eyebrow reveal">{zh ? "定价与边界" : "Pricing & boundaries"}</p>
					<h1 className="display pricing-hero__title reveal">
						{zh ? "客户端免费，模型按量，边界讲清。" : "Free client, models by usage, boundaries in the open."}
					</h1>
					<p className="pricing-hero__sub reveal">
						{zh
							? "Centfox 是 Aicentos 的桌面 Agent：一个 Key，编码与内容创作全在桌面跑完。收费、账号、Key、数据与锁定——这一页全部说清，不用猜。"
							: "Centfox is the Aicentos desktop agent: one key for coding and content creation, run on your desktop. Pricing, accounts, keys, data and lock-in — all spelled out on this page."}
					</p>
					<div className="pricing-hero__actions reveal">
						<Link to="/download" className="btn btn--solid btn--lg">
							<Icon.Download />
							<span>{zh ? "下载客户端" : "Download"}</span>
						</Link>
						<ExternalLink href="https://aicentos.com" className="link-arrow">
							{zh ? "去 Aicentos 拿 Key" : "Get a key at Aicentos"}
							<span>
								<Icon.Arrow size={14} />
							</span>
						</ExternalLink>
					</div>
				</div>
			</section>

			<section className="band band--tight">
				<div className="wrap">
					<div className="pricing-cards">
						{CARDS.map((card, index) => (
							<article className="pricing-card reveal" key={card.title.zh} style={{ "--i": index } as React.CSSProperties}>
								<p className="pricing-card__title">{t(card.title)}</p>
								<p className="pricing-card__price">{t(card.price)}</p>
								<ul className="pricing-card__points">
									{card.points.map((point) => (
										<li key={point.zh}>{t(point)}</li>
									))}
								</ul>
							</article>
						))}
					</div>
				</div>
			</section>

			<section className="band band--tight">
				<div className="wrap">
					<header className="section-head reveal">
						<p className="eyebrow">{zh ? "边界" : "Boundaries"}</p>
						<h2 className="display display--sm">{zh ? "八件事，一次说清" : "Eight things, stated plainly"}</h2>
					</header>
					<dl className="pricing-boundaries reveal">
						{BOUNDARIES.map((row) => (
							<div className="pricing-boundary" key={row.label.zh}>
								<dt>{t(row.label)}</dt>
								<dd>{t(row.value)}</dd>
							</div>
						))}
					</dl>
					<p className="pricing-note reveal">
						{zh ? "企业供应与批量接入，直接联系 " : "For enterprise supply and volume access, contact "}
						<a href="mailto:aicentos.ai@gmail.com">aicentos.ai@gmail.com</a>
						{zh ? "。" : "."}
					</p>
				</div>
			</section>
		</>
	);
}
