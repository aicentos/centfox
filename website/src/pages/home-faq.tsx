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
		hint: "Aicentos 的桌面 Agent",
		a: "Aicentos 的桌面 AI Agent 客户端：一个 Key，编码与内容创作全在桌面跑完。写代码、做画布、剪视频、整理文档、跑批量与定时任务，都在同一个工作区里，任务跑在你自己的电脑上。",
	},
	{
		key: "free",
		q: "免费吗？",
		hint: "客户端免费，模型按量",
		a: "客户端免费、全功能、没有订阅档位。花钱的只有模型用量：用 Aicentos 就按 Aicentos 额度扣，用自己的服务商就付给服务商。边界细节在定价与边界页一页讲清。",
	},
	{
		key: "account",
		q: "要注册账号吗？",
		hint: "免账号、免登录",
		a: "不用。下载装上就能用全部功能。Aicentos 账号只用来拿 Key 和看用量；连接自己的模型时，连这个也不需要。",
	},
	{
		key: "key",
		q: "Key 放在哪？会不会被你们拿走？",
		hint: "保存在本机，直连服务商",
		a: "Key 保存在本机，密钥进系统钥匙串。请求从你的电脑直连你配置的服务商，不经 Centfox 服务器转发；导入 Key 总是新增条目，不覆盖已有配置。",
	},
	{
		key: "without",
		q: "不用 Aicentos 行吗？",
		hint: "任意服务商都能接",
		a: "行。任意服务商与端点都能加，本地模型也可以。Aicentos 预置只是省事：一把 Key 双协议，Claude 格式走 https://aicentos.com，OpenAI 格式走 https://aicentos.com/v1，模型自动拉取。",
	},
	{
		key: "privacy",
		q: "我的数据去哪？有遥测吗？",
		hint: "本机优先，遥测硬关",
		a: "会话、工作区与文件在本机 ~/.centfox，本地文件默认本地处理。遥测硬关，没有使用统计与崩溃上报。使用在线模型时，提示词与任务所需内容会发送给该模型服务。",
	},
	{
		key: "update",
		q: "怎么更新？旧会话能带过来吗？",
		hint: "自动检查，五家会话可导入",
		a: "启动时与每两小时检查更新，设置里也能手动检查，更新中心汇总客户端与官方插件。旧会话可从 Claude Code、Codex、Gemini、OpenCode、OpenClaw 导入继续聊，Centfox 会话也能导出搬走。",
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
					<p className="lede">{t("免费吗、要账号吗、Key 在哪、数据去哪——先把顾虑说清，再开始。")}</p>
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
