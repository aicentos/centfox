import { Icon, Link, ExternalLink } from "../app/ui";
import { type LocalizedText, useLang } from "../app/lang";

type Section = {
	num: string;
	title: LocalizedText;
	paras: LocalizedText[];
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
				zh: "核心插件随应用预装；官方可选插件从 centfox-plugins 仓库按需安装，社区扩展从能力市场安装，也可以添加自己的仓库。安装前，请先核对来源和所需权限。",
				en: "Core plugins ship with the app. Optional official plugins install on demand from the centfox-plugins repository, community extensions come from the marketplace, and you can add your own repository. Check the source and permissions before installing.",
			},
		],
	},
	{
		num: "04",
		title: { zh: "哪些内容会发送给模型", en: "What reaches the model" },
		paras: [
			{
				zh: "工作区文件保存在你的电脑上。使用在线模型时，提示词和任务所需的文件内容会发送给模型服务。处理敏感项目之前，请先确认可共享的范围。",
				en: "Workspace files stay on your computer. When you use an online model, prompts and relevant file contents go to the model service. Check what you can share before working with sensitive projects.",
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
					<img className="about-portrait" src="/mascot/tea.webp" width="520" height="520" alt="" />
					<p className="eyebrow reveal">{zh ? "关于 Centfox" : "About Centfox"}</p>
					<h1 className="display about-hero__title reveal">{zh ? "大家好，我叫小狐狸。" : "Hi, I'm the little fox."}</h1>
					<p className="about-hero__sub reveal">
						{zh
							? "Centfox 是 Aicentos 打造的桌面 AI Agent。我住在你的工作区里，陪你读文件、写代码，也会在桌面上陪你喝杯茶。"
							: "Centfox is a desktop AI agent by Aicentos. I help you read files and write code, and keep you company on your desktop during tea breaks."}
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

							</div>
						</article>
					))}
				</div>
			</section>

			<section className="about-vision">
				<div className="wrap">
					<h2 className="display display--md about-vision__title reveal">{zh ? "项目来源" : "Project origins"}</h2>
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
						<ExternalLink href="mailto:aicentos.ai@gmail.com" className="link-arrow">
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
