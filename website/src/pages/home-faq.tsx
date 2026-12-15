import type { CSSProperties, KeyboardEvent } from "react";
import { ArrowUp } from "lucide-react";
import { pauseHandlers, useAutoRotate } from "../app/auto-rotate";
import { Glyph } from "../app/icons";
import { useTr } from "../app/i18n";
import "./home-faq.css";

/* 首页 FAQ 区块：数据、组件与专属样式（home-faq.css）放在一起，单独修改不必翻 home.tsx。
 * 右侧对话窗的 chat__* 样式与 features 页共享，仍在全局 style.css。 */

/* 回答上方展示的三步：真实会话里工具是一条条落的，这里只留名称与耗时 */
const TRACE = ["检索知识库", "读取文档", "汇总回答"];
const TRACE_TIME = ["0.4s", "0.3s", "1.1s"];

const FAQ = [
	{
		key: "what",
		q: "什么是 Centfox？",
		hint: "产品与品牌形象",
		a: "Aicentos 的桌面 AI Agent 客户端：一套本地优先的 AI Agent 桌面应用，对话、编码、文档、数据库、批量任务、定时任务与设计画布都在同一个工作区里。粘贴 Aicentos Key 即用，也可以连接自己的模型与端点。",
	},
	{
		key: "open",
		q: "如何使用 Aicentos 模型？",
		hint: "一个密钥，两种协议",
		a: "在模型配置中选择 Aicentos 的 Claude 或 OpenAI 预设，填入 Aicentos Key，再选择默认模型。",
	},
	{
		key: "extend",
		q: "Centfox 能扩展哪些能力？",
		hint: "内置、官方可选与社区，都能装、也能自己写",
		a: "插件与技能能给应用加面板、加工具，MCP 能接外部服务。核心插件随应用预装，官方可选插件从 centfox-plugins 按需安装，社区扩展从能力市场装；三者也能自己写。装不装由你决定。",
	},
	{
		key: "privacy",
		q: "我的数据安全吗？",
		hint: "会话保存在本机",
		a: "会话、工作区、知识库与数据库连接默认都在本机 ~/.centfox，密钥存系统钥匙串；没有遥测、没有崩溃上报，出站请求只发生在你配置的服务商与插件上。",
	},
	{
		key: "plugin",
		q: "插件能做什么？",
		hint: "扩展应用本身，而不只是多一个工具",
		a: "扩展应用本身，而不只是多一个工具：新增侧栏面板、活动区标签页与命令，接入数据库、外部 API 或内部系统，并把结果留在同一份工作区记录里。",
	},
];


/* ---------- FAQ ---------- */

export function Faq() {
	const t = useTr();
	// 左侧问题自己轮：当作「有人在陆续提问」，右侧回答跟着换
	const qa = useAutoRotate(FAQ.length, 5600);
	const current = FAQ[qa.index] ?? FAQ[0];

	// 名单是 listbox：方向键在选项间走，焦点跟着走，自动轮播此时暂停
	const onListKey = (event: KeyboardEvent<HTMLDivElement>) => {
		const keys = ["ArrowDown", "ArrowUp", "Home", "End"];
		if (!keys.includes(event.key)) return;
		event.preventDefault();
		const next =
			event.key === "Home"
				? 0
				: event.key === "End"
					? FAQ.length - 1
					: (qa.index + (event.key === "ArrowDown" ? 1 : FAQ.length - 1)) % FAQ.length;
		qa.setIndex(next);
		event.currentTarget.querySelectorAll<HTMLButtonElement>("button")[next]?.focus();
	};

	return (
		<section className="band" data-section="faq">
			<div className="wrap">
				<header className="section-head section-head--center reveal">
					<p className="eyebrow">{t("问问 Centfox")}</p>
					<h2 className="display display--md">{t("开始使用前，人们最关心什么？")}</h2>
					<p className="lede">{t("关于模型、隐私、能力与插件的真实问题，用产品本身来回答。")}</p>
				</header>

				<div className="faq-layout">
					<div
						className="faq-list"
						id="faqList"
						role="listbox"
						aria-label={t("产品常见问题")}
						onKeyDown={onListKey}
						{...pauseHandlers(qa)}
					>
						{FAQ.map((item, index) => (
							<button
								key={item.key}
								id={`faq-${item.key}`}
								className={index === qa.index ? "faq-q is-active" : "faq-q"}
								type="button"
								role="option"
								aria-selected={index === qa.index}
								onClick={() => qa.setIndex(index)}
							>
								<span className="faq-q__ask">
									<span className="faq-q__num">{`0${index + 1}`}</span>
									<span className="faq-q__text">{t(item.q)}</span>
								</span>
								<em>{t(item.hint)}</em>
								{index === qa.index && qa.playing ? (
									<span
										className="faq-q__bar"
										key={`${item.key}-${qa.index}`}
										aria-hidden="true"
										style={{ animationDuration: `${qa.dwell}ms` }}
									/>
								) : null}
							</button>
						))}
					</div>

					<div className="chat" aria-live="polite">
						<div className="chat__bar">
							<span className="window__dots">
								<i />
								<i />
								<i />
							</span>
							<span className="chat__title">{t("认识 Centfox")}</span>
							<em className="chat__sub">{t("Centfox · 问答会话")}</em>
						</div>
						{/* key 换成问题就重挂一次，CSS 才能把「提问 → 思考 → 回答」重放一遍 */}
						<div className="chat__body" key={current.key}>
							<p className="chat__q">{t(current.q)}</p>
							<div className="chat__typing" aria-hidden="true">
								<i />
								<i />
								<i />
							</div>
							<div className="chat__answer">
								<div className="chat__who">
									<img src="/mascot/icon.webp" width="20" height="20" alt="" />
									<span>CENTFOX</span>
								</div>
								<ol className="chat__trace" aria-hidden="true">
									{TRACE.map((name, index) => (
										<li key={name} style={{ "--i": index } as CSSProperties}>
											<span className="chat__trace-dot" />
											<span>{t(name)}</span>
											<span className="chat__trace-time">{TRACE_TIME[index]}</span>
										</li>
									))}
								</ol>
								<p className="chat__text">{t(current.a)}</p>
								<div className="chat__srcs" aria-hidden="true">
									<span className="chat__srcs-label">{t("依据")}</span>
									<span>{t(current.hint)}</span>
								</div>
							</div>
						</div>
						<div className="chat__input">
							<span>{t("问 Centfox…")}</span>
							<span className="chat__send" aria-hidden="true">
								<Glyph icon={ArrowUp} size={12} />
							</span>
						</div>
					</div>
				</div>
			</div>
		</section>
	);
}
