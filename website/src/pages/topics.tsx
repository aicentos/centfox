import { type LocalizedText, useLang } from "../app/lang";
import type { RoutePath } from "../app/pages";
import { ExternalLink, Icon, Link } from "../app/ui";

/**
 * SEO 专题页：对比、会话迁移、worktree、远程控制。
 * 与 discovery.ts 的预渲染快照同口径——改这里的说法时同步改快照，
 * 否则爬虫读到的与用户看到的不一致。
 */
export type TopicPath = Extract<RoutePath, "/compare" | "/session-migration" | "/worktree" | "/remote-control">;

type TopicSection = { title: LocalizedText; paras: LocalizedText[] };
type Topic = {
	eyebrow: LocalizedText;
	title: LocalizedText;
	sub: LocalizedText;
	sections: TopicSection[];
	points: LocalizedText[];
	docsHref: string;
	docsLabel: LocalizedText;
};

const TOPICS: Record<TopicPath, Topic> = {
	"/compare": {
		eyebrow: { zh: "对比", en: "Compare" },
		title: {
			zh: "Centfox vs Cursor / Claude Code / Codex：桌面 Agent 怎么选",
			en: "Centfox vs Cursor, Claude Code and Codex: choosing your agent",
		},
		sub: {
			zh: "IDE 内嵌、终端 CLI、桌面 Agent 是三种不同形态。选哪个，取决于你想让 Agent 在哪里干活、模型能不能自己挑、离开电脑后还能不能跟进。",
			en: "IDE-embedded assistants, terminal CLIs and desktop agents are three different shapes. The right pick depends on where the agent works, whether you choose the model, and whether you can follow along away from your desk.",
		},
		sections: [
			{
				title: { zh: "三种形态，各擅长什么", en: "Three shapes, three strengths" },
				paras: [
					{
						zh: "Cursor 这类 IDE 内嵌工具离代码最近：补全、内联改写、看 diff 都在编辑器里完成，适合整天泡在编辑器里的人。Claude Code、Codex 这类终端 CLI 轻、快、可脚本化，适合已经把工作流建在终端里的人。Centfox 是桌面 Agent：一个独立工作台同时管代码项目、文档表格、批量与定时任务，适合想把「交代一件事、看它做完、审阅结果」当作主要工作方式的人。",
						en: "IDE-embedded tools like Cursor sit closest to the code: completion, inline edits and diffs all happen in the editor. Terminal CLIs like Claude Code and Codex are light, fast and scriptable for people whose workflow already lives in a terminal. Centfox is a desktop agent: one workbench for code projects, documents, spreadsheets, batch and scheduled tasks — for people who want to hand over a task, watch it run, and review the result.",
					},
				],
			},
			{
				title: { zh: "模型选择：不被单一厂商绑定", en: "Model choice without vendor lock-in" },
				paras: [
					{
						zh: "Centfox 预置 Aicentos 双协议：一把 Key，Claude 格式走 https://aicentos.com，OpenAI 格式走 https://aicentos.com/v1，连接后自动拉取可用模型，Claude、GPT、Gemini、DeepSeek、Grok 等在同一个客户端里切换。你也可以连接自己的模型与端点，数据流向由你选择的服务决定。",
						en: "Centfox ships both Aicentos protocol presets: one key, Claude format at https://aicentos.com and OpenAI format at https://aicentos.com/v1, with models loaded automatically — Claude, GPT, Gemini, DeepSeek, Grok and more in one client. You can also connect your own models and endpoints, and data flows where your chosen service takes it.",
					},
				],
			},
			{
				title: { zh: "不只是写代码", en: "More than coding" },
				paras: [
					{
						zh: "Work 模式处理会议纪要、表格、文档与演示文稿；统一文件预览直接打开 Office、媒体与数据文件，缺渲染器时动态推荐真实上架的预览插件。会话可在 Git worktree 里隔离运行，旧会话能从 Claude Code、Codex、Gemini、OpenCode、OpenClaw 迁移进来继续。离开电脑时，浏览器打开 Web 版就能远程操控桌面上的 Centfox。",
						en: "Work mode handles meeting notes, spreadsheets, documents and decks; unified file preview opens Office, media and data files in place, recommending a real listed preview plugin when no renderer is installed. Sessions can run isolated in Git worktrees, and old sessions migrate in from Claude Code, Codex, Gemini, OpenCode and OpenClaw. Away from your computer, the web app drives your desktop Centfox from a browser.",
					},
				],
			},
			{
				title: { zh: "什么时候不该选 Centfox", en: "When Centfox is not the pick" },
				paras: [
					{
						zh: "如果你只需要编辑器里的补全与内联改写，IDE 内嵌工具更顺手；如果你的自动化全在 shell 脚本里，终端 CLI 更贴合。Centfox 基于开源项目 Open Astravia（Apache-2.0）二次开发，构建暂未签名，macOS 首次打开需右键打开、Windows 可能出现 SmartScreen 提示——介意这两点的话，先想清楚再下载。",
						en: "If all you need is in-editor completion and inline edits, an IDE tool fits better; if your automation lives in shell scripts, a terminal CLI fits better. Centfox is built on the open-source Open Astravia (Apache-2.0) and builds are not yet code-signed, so macOS needs a right-click open the first time and Windows may show SmartScreen — weigh that before downloading.",
					},
				],
			},
		],
		points: [
			{ zh: "桌面工作台：代码、文档、表格、批量与定时任务一处处理", en: "Desktop workbench for code, documents, spreadsheets, batch and scheduled tasks" },
			{ zh: "一把 Aicentos Key 双协议接入，模型自动拉取、自由切换", en: "One Aicentos key, both protocols, models loaded automatically" },
			{ zh: "会话 Git worktree 隔离、快照恢复与自动清理", en: "Git worktree session isolation with snapshots and auto-cleanup" },
			{ zh: "五家会话迁移：Claude Code / Codex / Gemini / OpenCode / OpenClaw", en: "Session migration from Claude Code, Codex, Gemini, OpenCode and OpenClaw" },
			{ zh: "Web 版远程控制桌面客户端", en: "Web remote control of the desktop client" },
			{ zh: "Skill、插件与 MCP 扩展，官方可选插件按需安装", en: "Skills, plugins and MCP, with optional official plugins on demand" },
		],
		docsHref: "https://centfox.aicentos.com/docs/guides/centfox-vs-cursor-claude-code/",
		docsLabel: { zh: "读深度对比指南", en: "Read the in-depth comparison" },
	},
	"/session-migration": {
		eyebrow: { zh: "会话迁移", en: "Session migration" },
		title: {
			zh: "把 Claude Code / Codex 等五家的旧会话迁进 Centfox",
			en: "Migrate sessions from Claude Code, Codex and three more tools",
		},
		sub: {
			zh: "换工具最怕丢上下文。Centfox 并行扫描本机五家 Agent 的会话记录，挑中哪些就导入哪些，导入后是能继续对话的 Centfox 会话，不是只读存档。",
			en: "Switching tools usually means losing context. Centfox scans five agents' local session stores in parallel; you pick what to import, and imports land as continuable Centfox sessions, not read-only archives.",
		},
		sections: [
			{
				title: { zh: "支持哪五家", en: "The five sources" },
				paras: [
					{
						zh: "Claude Code（~/.claude/projects）、Codex（~/.codex/sessions）、Gemini（~/.gemini/tmp 下的项目聊天记录）、OpenCode（本地 SQLite 数据库）与 OpenClaw。扫描是只读的：只读元数据与首尾片段做列表和预览，不改动源文件，路径也做了包含与真实路径校验。",
						en: "Claude Code (~/.claude/projects), Codex (~/.codex/sessions), Gemini (project chats under ~/.gemini/tmp), OpenCode (its local SQLite database) and OpenClaw. Scanning is read-only — metadata and head/tail snippets for listing and preview, source files untouched, with path containment and realpath checks.",
					},
				],
			},
			{
				title: { zh: "怎么导入", en: "How importing works" },
				paras: [
					{
						zh: "在「设置 → 存储空间 → 会话迁移」里按来源筛选、搜索、勾选，先预览前 30 条再批量导入。用户与助手消息、思考、工具调用与结果都会映射过来；各家注入的伪消息会被剥掉，认不出的内容块降级为文本保留原文，不丢内容。已导入的会话有去重台账，重复导入不会生成副本；删掉后想再导也可以。",
						en: "Under Settings → Storage → Session migration, filter by source, search, select, preview the first 30 messages, then import in batch. User and assistant messages, thinking, tool calls and results are mapped; injected pseudo-messages are stripped, and unrecognized blocks degrade to text with the original preserved. A dedupe ledger prevents duplicate imports, and deleted imports can be brought back.",
					},
				],
			},
			{
				title: { zh: "Centfox 自己的会话也能搬家", en: "Moving Centfox sessions between machines" },
				paras: [
					{
						zh: "单条会话可导出 Markdown 或 JSON，批量导出成带元数据的会话包；换电脑时导入同一文件即可，指纹去重、冲突时可选跳过或复制，单条失败不影响其余。配合 Web 版远程控制，桌面与浏览器之间也不用反复导出。",
						en: "Export a single session as Markdown or JSON, or a batch package with metadata; import the same file on the new machine with fingerprint dedupe and skip-or-copy conflict handling, one failure never blocking the rest. Together with web remote control, you rarely need to export just to switch screens.",
					},
				],
			},
		],
		points: [
			{ zh: "五家并行扫描：Claude Code / Codex / Gemini / OpenCode / OpenClaw", en: "Five sources scanned in parallel" },
			{ zh: "只读扫描，不改动源会话文件", en: "Read-only scan; source files untouched" },
			{ zh: "筛选、搜索、预览后选择导入", en: "Filter, search and preview before importing" },
			{ zh: "导入后可继续对话，工具调用与结果一并映射", en: "Continuable sessions with tool calls and results mapped" },
			{ zh: "去重台账防重复，删后可再导", en: "Dedupe ledger; re-import after deletion" },
			{ zh: "自有会话 Markdown / JSON 导出与批量会话包", en: "Markdown / JSON export and batch session packages" },
		],
		docsHref: "https://centfox.aicentos.com/docs/product/session-migration/",
		docsLabel: { zh: "查看使用文档", en: "Read the docs" },
	},
	"/worktree": {
		eyebrow: { zh: "Git Worktree", en: "Git worktree" },
		title: {
			zh: "会话跑在自己的 Git worktree 里，互不干扰",
			en: "Every session in its own Git worktree",
		},
		sub: {
			zh: "多个 Agent 会话同时改同一个项目，最怕互相踩文件。Centfox 让会话在独立 worktree 里运行：分支、改动、收尾都隔离，确认后再应用回项目目录。",
			en: "Parallel agent sessions editing one project step on each other's files. Centfox runs sessions in isolated Git worktrees — branch, changes and wrap-up kept apart, applied back to the project only when you confirm.",
		},
		sections: [
			{
				title: { zh: "从哪里开始", en: "Starting a worktree session" },
				paras: [
					{
						zh: "新建会话时选一个已有 worktree、现建一个，或直接从一个打开的 PR 开始；分支名可以交给 AI 按你的第一条消息起名。侧栏与标题会显示「项目 / 分支」，一眼分清每个会话在改哪条线。",
						en: "On the new-session page, pick an existing worktree, create one on send, or start straight from an open PR; AI can name the branch from your first message. The sidebar and title read project / branch, so every session's line of work is obvious.",
					},
				],
			},
			{
				title: { zh: "收尾：应用、撤销、冲突交 Agent", en: "Wrap-up: apply, undo, conflicts to the agent" },
				paras: [
					{
						zh: "项目详情里集中管理 worktree：把改动应用回项目目录，应用后还能撤销一次；出现冲突时可以交给 Agent 在新会话里合并。删除 worktree 时可留快照，之后会话能把它恢复到原路径，已提交、未提交、新增与删除的文件都在。",
						en: "Project details manage worktrees in one place: apply changes back to the project directory, undo that apply once if needed, and hand conflicts to the agent in a new session. Deleting a worktree can leave a snapshot its session later restores — committed, uncommitted, new and deleted files intact.",
					},
				],
			},
			{
				title: { zh: "不堆垃圾：自动清理与会话搬移", en: "No pile-up: auto-cleanup and session moving" },
				paras: [
					{
						zh: "「设置 → 存储」可按闲置时长或数量自动清理自建 worktree，清理前留快照，不动运行中与置顶的会话。闲置会话也能在项目目录与 worktree 之间搬移，改动原样保留；手机端会显示分支，worktree 已删除时也会说明原因。",
						en: "Settings → Storage auto-cleans idle Centfox worktrees by age or count, always with a snapshot, never touching running or pinned sessions. Idle sessions move between the project folder and a worktree with changes intact, and mobile shows the branch — or why a deleted worktree is gone.",
					},
				],
			},
		],
		points: [
			{ zh: "新建会话选 worktree、现建或从 PR 开始", en: "Pick, create, or start from a PR" },
			{ zh: "AI 按首条消息起名分支，侧栏显示项目 / 分支", en: "AI-named branches; project / branch in the sidebar" },
			{ zh: "应用回项目目录，可撤销一次", en: "Apply back to the project, undo once" },
			{ zh: "冲突交给 Agent 在新会话合并", en: "Conflicts handed to the agent" },
			{ zh: "删除留快照，会话可恢复", en: "Snapshot on delete, restorable from the session" },
			{ zh: "按闲置时长或数量自动清理", en: "Auto-cleanup by age or count" },
		],
		docsHref: "https://centfox.aicentos.com/docs/product/worktree/",
		docsLabel: { zh: "查看使用文档", en: "Read the docs" },
	},
	"/remote-control": {
		eyebrow: { zh: "远程控制", en: "Remote control" },
		title: {
			zh: "Web 版远程控制：浏览器里操控桌面上的 Centfox",
			en: "Web remote control: drive desktop Centfox from a browser",
		},
		sub: {
			zh: "离开电脑也不用断线。在浏览器打开 Web 版，配对桌面客户端，就能查看会话、新建任务、跟进进度，任务仍跑在你自己的机器上。",
			en: "Leave your desk without dropping the thread. Open the web app, pair with the desktop client, and check sessions, start tasks and follow progress — while everything still runs on your own machine.",
		},
		sections: [
			{
				title: { zh: "怎么配对", en: "Pairing" },
				paras: [
					{
						zh: "桌面端生成连接码或配对链接，浏览器里输入连接码、粘贴链接，或扫官网首页的二维码打开 Web 版一键授权（链接 10 分钟有效）。配对凭证保存在浏览器本地，下次打开直接连；多标签页打开时只有一个标签接管连接，不会互相顶替。",
						en: "The desktop shows a connection code or pairing link; enter the code, paste the link, or scan the QR code on the homepage for one-click browser authorization (links live 10 minutes). Credentials stay in the browser for next time, and with several tabs open only one holds the connection instead of tabs kicking each other off.",
					},
				],
			},
			{
				title: { zh: "远程能做什么", en: "What you can do remotely" },
				paras: [
					{
						zh: "会话列表带状态徽标，可筛选与搜索；能新建会话、发消息、传附件与粘贴图片，离线时消息排队、恢复连接后自动发出。文件只读预览，远程桌面可看可操作；页面打开时有本地通知提醒任务完成。",
						en: "Sessions carry status chips with filter and search; start sessions, send messages, attach files and paste images, with an offline queue that flushes on reconnect. Files preview read-only, the remote desktop is viewable and controllable, and local notifications flag finished tasks while the page is open.",
					},
				],
			},
			{
				title: { zh: "连接与数据边界", en: "Connection and data boundaries" },
				paras: [
					{
						zh: "Web 版经中继与桌面端建立连接，远程桌面走 WebRTC 并配 TURN 穿透；工作区与文件始终在你的电脑上，在线模型只收到提示词与任务所需内容。真 Web Push（关掉页面也能推送）尚未上线，通知目前只在页面打开时出现——这一点先说清楚。",
						en: "The web app connects to the desktop through a relay, with WebRTC plus TURN for the remote desktop; workspaces and files stay on your computer, and online models receive only prompts and task-relevant content. True Web Push — notifications with the page closed — is not live yet; notifications appear while the page is open. Said plainly up front.",
					},
				],
			},
		],
		points: [
			{ zh: "连接码 / 配对链接 / 扫码一键授权", en: "Connection code, pairing link or QR authorization" },
			{ zh: "会话状态、筛选与搜索", en: "Session status, filter and search" },
			{ zh: "新建任务、附件与图片粘贴、离线排队", en: "New tasks, attachments, image paste, offline queue" },
			{ zh: "文件只读预览与远程桌面", en: "Read-only file preview and remote desktop" },
			{ zh: "任务仍跑在自己的机器上", en: "Tasks still run on your own machine" },
			{ zh: "PWA 外壳，可添加到主屏幕", en: "PWA shell, add to home screen" },
		],
		docsHref: "https://centfox.aicentos.com/docs/guides/centfox-web-remote-control/",
		docsLabel: { zh: "读远程控制指南", en: "Read the remote-control guide" },
	},
};

export const TOPIC_PATHS = Object.keys(TOPICS) as TopicPath[];

export function TopicPage({ path }: { path: TopicPath }) {
	const { lang } = useLang();
	const zh = lang === "zh";
	const topic = TOPICS[path];
	const t = (text: LocalizedText) => (zh ? text.zh : text.en);

	return (
		<>
			<section className="page-hero">
				<div className="hero__grid" aria-hidden="true" />
				<div className="page-hero__glow" aria-hidden="true" />
				<div className="wrap">
					<p className="eyebrow reveal">{t(topic.eyebrow)}</p>
					<h1 className="display page-hero__title reveal">{t(topic.title)}</h1>
					<p className="page-hero__sub reveal">{t(topic.sub)}</p>
					<div className="about-hero__actions reveal">
						<Link to="/download" className="btn btn--solid btn--lg">
							<Icon.Download />
							<span>{zh ? "下载客户端" : "Download"}</span>
						</Link>
						<ExternalLink href={topic.docsHref} className="link-arrow">
							{t(topic.docsLabel)}
							<span>
								<Icon.Arrow />
							</span>
						</ExternalLink>
					</div>
				</div>
			</section>

			<section className="about-story">
				<div className="wrap">
					{topic.sections.map((section, index) => (
						<article className="story-block reveal" key={section.title.zh} style={{ "--i": index } as React.CSSProperties}>
							<span className="story-block__num">{String(index + 1).padStart(2, "0")}</span>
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
					<article className="story-block reveal">
						<span className="story-block__num">{String(topic.sections.length + 1).padStart(2, "0")}</span>
						<div className="story-block__body">
							<h2 className="story-block__title">{zh ? "要点" : "Highlights"}</h2>
							<ul className="topic-points">
								{topic.points.map((point) => (
									<li key={point.zh}>{t(point)}</li>
								))}
							</ul>
						</div>
					</article>
				</div>
			</section>

			<section className="close-band">
				<div className="closer__glow" aria-hidden="true" />
				<div className="wrap close-band__inner">
					<h2 className="display display--md reveal">{zh ? "一把 Key，跑遍所有大模型。" : "One key, every major model."}</h2>
					<p className="lede reveal">
						{zh
							? "下载 Centfox，粘贴 Aicentos Key 即可开工；也可以连接自己的模型与端点。"
							: "Download Centfox, paste your Aicentos key and go — or connect your own models and endpoints."}
					</p>
					<div className="close-band__actions reveal">
						<Link to="/download" className="btn btn--solid btn--lg">
							{zh ? "下载客户端" : "Download"}
						</Link>
						<Link to="/features" className="link-arrow">
							{zh ? "看全部功能" : "See all features"}
							<span>
								<Icon.Arrow />
							</span>
						</Link>
					</div>
				</div>
			</section>
		</>
	);
}
