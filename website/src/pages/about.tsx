import { Icon, Link, ExternalLink } from "../app/ui";
import { type LocalizedText, useLang } from "../app/lang";

/** 关于页：参考站的排版是「标题段 + 四个编号长文段 + 收尾 CTA」，全文字，不放插图。 */
type Section = {
	num: string;
	title: LocalizedText;
	paras: LocalizedText[];
	quote?: LocalizedText;
};

const SECTIONS: Section[] = [
	{
		num: "01",
		title: { zh: "Centfox 从哪里开始", en: "Where Centfox started" },
		paras: [
			{
				zh: "Aicentos 推出 Centfox，希望让你在自己的电脑上直接处理项目里的文件。选定一个文件夹，填入 Aicentos Key，就可以开始工作。",
				en: "Aicentos created Centfox to help you work directly with project files on your computer. Choose a folder and enter your Aicentos key to get started.",
			},
		],
		quote: {
			zh: "智能体的价值不在于展示它能回答什么，而在于真正完成工作中的复杂问题，并稳定地交付结果。",
			en: "An agent is worth what it finishes, not what it can talk about.",
		},
	},
	{
		num: "02",
		title: { zh: "Centfox 是什么", en: "What Centfox is" },
		paras: [
			{
				zh: "Centfox 是一个为真实工作而生的桌面 AI Agent。你可以在同一个工作区里整理资料、分析数据和编写代码，也可以把重复的任务设为定时执行。",
				en: "Centfox is a desktop AI agent for everyday work. Organize documents, analyze data and write code in one workspace, or schedule recurring tasks.",
			},
		],
		quote: { zh: "你的数据，属于你。你的隐私，由你掌控。", en: "Your data belongs to you. Your privacy stays in your hands." },
	},
	{
		num: "03",
		title: { zh: "如何扩展工作台", en: "How to extend your workspace" },
		paras: [
			{
				zh: "用 Skill 保存常用步骤，用插件添加面板和工具，或通过 MCP 连接已有服务。",
				en: "Save a workflow as a skill, add panels and tools with plugins, or connect services through MCP.",
			},
			{
				zh: "可以从社区插件市场安装扩展，也可以添加自己的仓库。安装前，请先核对来源和所需权限。",
				en: "Install extensions from the community plugin marketplace or add your own repository. Check the source and permissions before installing.",
			},
		],
	},
	{
		num: "04",
		title: { zh: "我们要去的地方", en: "Where we are going" },
		paras: [
			{
				zh: "AI 正在改变每个人和每家企业的工作方式，但通用助手离「懂你的工作」还有距离。",
				en: "AI is changing how people and companies work, but general-purpose assistants are still far from understanding your specific work.",
			},
			{
				zh: "Centfox 想缩短这段距离：让每个用户、每家企业都能更快拥有贴合自身需求的 Agent——它理解你的工作方式，连接你的数据与工具，并始终运行在你可以掌控的边界之内。",
				en: "Centfox closes that gap: every user and every company should get an agent that fits their own work sooner — one that understands how you operate, connects your data and tools, and stays inside boundaries you control.",
			},
			{
				zh: "千人千个 Agent。这条路我们想和用户、开发者与企业一起走完。",
				en: "A thousand people, a thousand agents. We want to walk that road with users, developers and companies together.",
			},
		],
	},
];

export function AboutPage() {
	const { lang } = useLang();
	const zh = lang === "zh";
	const t = (text: LocalizedText) => (zh ? text.zh : text.en);

	return (
		<>
			<section className="about-hero">
				<div className="hero__grid" aria-hidden="true" />
				<div className="page-hero__glow" aria-hidden="true" />
				<div className="wrap about-hero__inner">
					<p className="eyebrow reveal">{zh ? "关于 Centfox" : "About Centfox"}</p>
					<h1 className="display about-hero__title reveal">{zh ? "大家好，我叫小狐狸。" : "Hi, I'm the little fox."}</h1>
					<p className="about-hero__sub reveal">
						{zh
							? "我是住在你电脑里的 AI 伙伴。Centfox 是一个为真实工作而生的桌面 AI Agent——我陪你完成各类真实任务，把想法、资料与目标，一步步变成真正可交付的结果。"
							: "I'm the AI companion living on your computer. Centfox is a desktop AI agent built for real work — I help you turn ideas, material and goals into results you can actually hand over."}
					</p>
					<div className="about-hero__actions reveal">
						<Link to="/download" className="btn btn--solid btn--lg">
							<Icon.Download />
							<span>{zh ? "下载客户端" : "Download"}</span>
						</Link>
						<ExternalLink href="https://centfox.aicentos.com/docs" className="link-arrow">
							{zh ? "阅读使用指南" : "Read the guide"}
							<span>
								<Icon.Arrow />
							</span>
						</ExternalLink>
					</div>
				</div>
			</section>

			<section className="about-story">
				<div className="wrap">
					{SECTIONS.map((section, index) => (
						<article className="story-block reveal" key={section.num} style={{ "--i": index } as React.CSSProperties}>
							<span className="story-block__num">{section.num}</span>
							<div className="story-block__body">
								<h2 className="story-block__title">{t(section.title)}</h2>
								{section.paras.map((para) => (
									<p className="story-block__para" key={para.zh.slice(0, 12)}>
										{t(para)}
									</p>
								))}
								{section.quote ? <p className="story-quote">{t(section.quote)}</p> : null}
							</div>
						</article>
					))}
				</div>
			</section>

			<section className="about-vision">
				<div className="wrap">
					<h2 className="display display--md about-vision__title reveal">{zh ? "千人千个 Agent。" : "A thousand people, a thousand agents."}</h2>
					<p className="lede reveal">
						{zh
							? "在这条通向 AI 未来的道路上，Centfox 希望与每一位用户、每一位开发者和每一家企业共同创造，也共同见证新的工作方式如何发生。"
							: "On the road to that future, Centfox wants to build with every user, every developer and every company — and to see new ways of working take shape together."}
					</p>
					<p className="lede reveal">
						{zh ? "Centfox 基于开源项目 " : "Centfox is based on the open-source project "}
						<ExternalLink href="https://github.com/maomaochong-ai/open-astravia">Open Astravia</ExternalLink>
						{zh ? " 二次开发。上游项目采用 Apache-2.0 许可。" : ". The upstream project is licensed under Apache-2.0."}
					</p>
				</div>
			</section>

			<section className="close-band">
				<div className="closer__glow" aria-hidden="true" />
				<div className="wrap close-band__inner">
					<h2 className="display display--md reveal">{zh ? "从真实工作开始。" : "Start from real work."}</h2>
					<p className="lede reveal">
						{zh
							? "下载客户端，在自己的环境里体验 Centfox；或直接与我们联系，聊聊你的场景。"
							: "Download the client and try Centfox in your own environment — or get in touch and tell us about your case."}
					</p>
					<div className="close-band__actions reveal">
						<Link to="/download" className="btn btn--solid btn--lg">
							{zh ? "下载客户端" : "Download"}
						</Link>
						<ExternalLink href="mailto:hello@centfox.aicentos.com" className="link-arrow">
							{zh ? "联系我们" : "Contact us"}
							<span>
								<Icon.Arrow />
							</span>
						</ExternalLink>
					</div>
				</div>
			</section>
		</>
	);
}
