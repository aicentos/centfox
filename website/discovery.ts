import { pageInfo, ROUTES, ROUTE_META, SITE_URL, versionPageInfo, versionPath, type RoutePath } from "./src/app/pages";
import { githubReleaseAssets, parseReleaseNotes } from "./src/lib/release-info";

/**
 * IndexNow 所有权验证 key：官网根目录的同名 .txt 文件内容即 key 本身，
 * 搜索引擎抓取该文件确认提交方有权推送本站 URL。轮换时同步改
 * website/public/<key>.txt、本常量与 scripts/ops/indexnow-ping.mjs。
 */
export const INDEXNOW_KEY = "d462dbff87ee9a535026c26a0004dd8a";
export const INDEXNOW_KEY_LOCATION = SITE_URL + "/d462dbff87ee9a535026c26a0004dd8a.txt";

/** 长尾深度指南：预渲染快照与 llms.txt 都内链到这三篇，sitemap 由 docs 站自动收录。 */
export const LONG_GUIDES = [
	{
		slug: "centfox-vs-cursor-claude-code",
		zh: "Centfox vs Cursor / Claude Code：桌面 Agent 怎么选",
		en: "Centfox vs Cursor and Claude Code: choosing a desktop agent",
		zhDescription: "对比 IDE 内嵌、终端 CLI 与桌面 Agent 三种形态，以及模型选择自由度、本地文件执行和远程操控的差异。",
		enDescription: "IDE-embedded, terminal CLI and desktop agent compared: model choice, local file execution and remote control.",
	},
	{
		slug: "aicentos-one-key",
		zh: "一把 Aicentos Key 接入所有大模型",
		en: "One Aicentos key for every major model",
		zhDescription: "Aicentos 双协议接入：Claude 格式走 https://aicentos.com，OpenAI 格式走 https://aicentos.com/v1，模型自动拉取。",
		enDescription: "Both protocols, preconfigured: Claude format at https://aicentos.com, OpenAI format at https://aicentos.com/v1, models loaded automatically.",
	},
	{
		slug: "centfox-web-remote-control",
		zh: "Centfox Web 版远程控制桌面 Agent",
		en: "Driving your desktop Centfox agent from the web",
		zhDescription: "在浏览器里配对并远程操控桌面上的 Centfox，离开电脑也能查看会话、新建任务并跟进进度。",
		enDescription: "Pair from a browser and remotely drive Centfox on your desktop: check sessions, start tasks and follow progress away from your computer.",
	},
] as const;

export function longGuideUrl(slug: string) {
	return SITE_URL + "/docs/guides/" + slug + "/";
}

const guides: Record<RoutePath, [string, string, string]> = {
	"/": [
		"getting-started/",
		"安装后填入 Aicentos Key，再选择工作区。Claude 格式使用 https://aicentos.com，OpenAI 格式使用 https://aicentos.com/v1。",
		"Enter your Aicentos Key and choose a workspace. Use https://aicentos.com for Claude and https://aicentos.com/v1 for OpenAI.",
	],
	"/features": [
		"examples/",
		"Work 可以整理会议纪要、分析表格。Coding 可以修改项目文件、运行测试并查看 Git 差异。",
		"Use Work to summarize meetings and analyze tables. Use Coding to edit files, run tests and review Git changes.",
	],
	"/marketplace": [
		"ecosystem/centfox-official-marketplace/",
		"插件、Skills、MCP 服务、组合包、官方可选插件与主题都在能力市场，条目实时来自官方索引，在客户端里一键安装。",
		"Plugins, Skills, MCP servers, bundles, official optional plugins and themes live in the marketplace, loaded live from the official index and installed in one click in the app.",
	],
	"/pricing": [
		"reference/security-and-data/",
		"客户端免费、免账号、遥测硬关；模型按 Aicentos 额度按量计费，Key 保存在本机，也可以连接自己的模型与端点。",
		"The client is free, needs no account and has telemetry hard-off; models are billed by Aicentos usage, your key stays local, and your own providers work too.",
	],
	"/download": [
		"getting-started/installation-and-updates/",
		"下载页根据设备推荐安装方式。Mac 当前版本提供 Apple Silicon 安装包，Intel 机型可在历史版本中下载旧版。",
		"The download page suggests an installer. Current Mac builds are for Apple Silicon; Intel Macs can use an earlier release from the history.",
	],
	"/about": [
		"reference/security-and-data/",
		"工作区保存在本机。使用在线模型时，提示词与任务相关的文件内容会发送给模型服务。",
		"Workspaces are local. Online models receive prompts and relevant file contents.",
	],
	"/compare": [
		"guides/centfox-vs-cursor-claude-code/",
		"深度对比见指南：IDE 内嵌、终端 CLI 与桌面 Agent 的取舍，以及模型选择与远程操控差异。",
		"See the in-depth guide: IDE-embedded, terminal CLI and desktop agent trade-offs, model choice and remote control.",
	],
	"/session-migration": [
		"product/session-migration/",
		"在「设置 → 存储空间 → 会话迁移」筛选、预览并导入旧会话；源文件只读不改。",
		"Filter, preview and import old sessions under Settings → Storage → Session migration; sources stay read-only.",
	],
	"/worktree": [
		"product/worktree/",
		"新建会话时选 worktree 或从 PR 开始，收尾应用回项目目录；清理在「设置 → 存储」。",
		"Pick a worktree or start from a PR on the new-session page, apply back at wrap-up; cleanup lives in Settings → Storage.",
	],
	"/remote-control": [
		"guides/centfox-web-remote-control/",
		"远程控制细节见指南：配对方式、离线排队、文件预览与数据边界。",
		"See the remote-control guide: pairing, offline queue, file preview and data boundaries.",
	],
};

function guide(path: RoutePath) {
	const [slug, zh, en] = guides[path];
	return { zh, en, href: SITE_URL + "/docs/" + slug };
}

type Snapshot = {
	zh: { paragraphs: string[]; points: string[] };
	en: { paragraphs: string[]; points: string[] };
};

/**
 * 每路由的预渲染正文快照：写进静态 HTML 的 #root，爬虫与无 JS 环境直接读到
 * 真实产品文案；JS 加载后 React 挂载即整体替换，不做隐藏处理，避免隐藏文本。
 * 文案口径与官网页面一致，改产品说法时两处一起改。
 */
const SNAPSHOTS: Record<RoutePath, Snapshot> = {
	"/": {
		zh: {
			paragraphs: [
				"Centfox 是 Aicentos 的桌面 Agent：编码与内容创作全在桌面跑完。支持 macOS、Windows 和 Linux，客户端免费、免账号、遥测硬关。在客户端里粘贴你的 Aicentos Key 即可开工：双协议预置已经配好，连接后自动拉取可用模型列表，不用手动填端点、协议细节，也不用逐个手填模型名；你也可以继续连接自己的模型与端点。",
				"Work 模式处理日常事务：整理会议纪要、分析表格、撰写文档与演示文稿、处理邮件与日程。Coding 模式面向真实项目：读代码、修改文件、运行命令与测试、审阅 Git 差异并提交，还能设计真实的 React 页面。",
				"工作区保存在本机，PDF、笔记、表格与导出文件可以原样加入知识库，不必先整理好文件夹。用 Skill 保存常用步骤，用插件添加面板和工具，或通过 MCP 连接已有服务；核心插件随应用预装，官方可选插件从 centfox-plugins 按需安装。文件预览统一分发：文档、媒体与数据文件直接在工作台打开，缺渲染器时动态推荐真实上架的预览插件，3D 模型预览就是这样安装的。离开电脑时，还可以在浏览器里打开 Web 版，远程操控桌面上的 Centfox。",
				"最近几个版本的新特性：会话迁移并行扫描 Claude Code、Codex、Gemini、OpenCode、OpenClaw 并导入继续聊，自有会话可导出 Markdown/JSON 换机；会话可在 Git worktree 里隔离运行，删除留快照可恢复、闲置自动清理；Codemode 把多步工具调用写成沙箱脚本；插件可声明配色主题；自动化有运行前置检查；Goal 目标模式自主推进；更新中心汇总客户端与官方插件更新；首启向导一键导入 Key；视频生成是独立内置插件；Magpie 接入引导在设置里，magpie-centfox 尚未发布到 npm。构建目前未签名。",
			],
			points: [
				"一把 Aicentos Key 双协议接入：Claude 格式 https://aicentos.com，OpenAI 格式 https://aicentos.com/v1",
				"连接后自动拉取模型列表，选好模型就能开始",
				"Work 与 Coding 双模式：文档、表格、演示文稿与代码项目一处处理",
				"审阅 Git 差异、运行测试并提交改动",
				"Skill、插件与 MCP 扩展工作台，官方可选插件按需安装",
				"统一文件预览与动态推荐安装，含官方 3D 模型预览",
				"会话迁移：五家导入继续聊，自有会话导出换机",
				"Git worktree 会话隔离、快照恢复与自动清理",
				"Web 版远程控制：浏览器配对桌面客户端",
				"Codemode、插件声明式主题、自动化预检与 Goal 目标模式",
				"更新中心、首启向导一键导入 Key、视频生成插件",
			],
		},
		en: {
			paragraphs: [
				"Centfox is the desktop AI agent client by Aicentos, available for macOS, Windows and Linux. Paste your Aicentos key and go: both protocol presets are preconfigured and the available models load automatically, so there are no endpoints to fill in and no model names to type by hand. You can also keep connecting your own models and endpoints.",
				"Work mode handles everyday tasks — meeting notes, spreadsheets, documents, decks, email and schedules. Coding mode works on real projects: it reads code, edits files, runs commands and tests, reviews Git diffs and commits, and can design real React pages.",
				"Workspaces stay on your machine, and PDFs, notes, tables and exported files can join the knowledge base as they are. Save repeatable steps as Skills, add panels and tools with plugins, or connect existing services over MCP; core plugins ship with the app and optional official plugins install on demand from centfox-plugins. File preview is unified: documents, media and data files open in the workbench, and when no renderer is installed Centfox recommends a real listed preview plugin — that is how the 3D model viewer arrives. Away from your computer, open the web app to drive the desktop client remotely.",
				"Recent releases added: session migration scanning Claude Code, Codex, Gemini, OpenCode and OpenClaw for import into continuable sessions, with Markdown/JSON export of your own; Git worktree session isolation with snapshot restore and idle auto-cleanup; Codemode running multi-step tool calls as sandboxed scripts; declarative plugin color themes; automation prechecks; autonomous Goal mode; an Update Center for client and official plugin updates; a first-run guide with one-click key import; video generation as its own built-in plugin; and a Magpie connection guide in Settings, with magpie-centfox not yet published on npm. Builds are not yet code-signed.",
			],
			points: [
				"One Aicentos key, both protocols: Claude format at https://aicentos.com, OpenAI format at https://aicentos.com/v1",
				"Models load automatically after connecting",
				"Work and Coding modes for documents, spreadsheets, decks and code projects",
				"Review Git diffs, run tests and commit changes",
				"Extend the workspace with Skills, plugins and MCP; optional official plugins install on demand",
				"Unified file preview with dynamic install recommendations, including the official 3D model viewer",
				"Session migration from five tools, plus export of your own sessions",
				"Git worktree session isolation, snapshot restore and auto-cleanup",
				"Web remote control: pair the desktop client from a browser",
				"Codemode, declarative plugin themes, automation prechecks and Goal mode",
				"Update Center, first-run one-click key import, video generation plugin",
			],
		},
	},
	"/features": {
		zh: {
			paragraphs: [
				"Centfox 的功能围绕真实工作展开。日常事务里，它能做收件摘要与回复草稿、从提纲到成稿撰写文档、清洗汇总与核对表格、把约定和提醒落到日历与清单，并生成图表等多种形态的回答，而不只是返回一段文字。",
				"编程协作时，Coding 模式会读项目代码、修改文件、运行命令与测试，再把 Git 差异摊开给你审阅，确认后提交。批量任务可以排队持续运行，跑完为止；运行中随时暂停或接管，每个任务的状态实时可见，也能并行推进多个工作流。",
				"能力广场与扩展机制让工作台按你的习惯生长：用 Skill 保存常用步骤，用插件添加面板、工具和回答组件，或通过 MCP 连接已有服务。核心插件随应用预装，官方可选插件在 centfox-plugins 仓库独立发版、按需安装，首个是预览 GLB、GLTF、OBJ、STL、FBX、PLY 的 model3d-viewer。统一文件预览覆盖对话附件、Agent 产物、文件管理器与活动面板：Office、媒体、SVG 与数据查看器四款官方插件预装，选区可发送给 Agent；本地没有渲染器时，按扩展名与 MIME 动态推荐官方源或能力市场里真实上架的预览插件安装，没有就如实提示暂不支持。信息不足时，Centfox 会主动澄清再动手，而不是猜错了重来。",
				"近几个版本的新特性：会话迁移导入 Claude Code、Codex、Gemini、OpenCode、OpenClaw 的旧会话继续聊；Git worktree 会话隔离带快照恢复与自动清理；Web 版远程控制桌面端；Codemode 沙箱脚本编排工具调用；插件声明式配色主题；自动化运行前置检查；Goal 目标模式；更新中心汇总客户端与官方插件更新；首启向导一键导入 Key；视频生成独立内置插件；Magpie 接入引导在设置里，magpie-centfox 尚未发布到 npm。构建目前未签名。",
			],
			points: [
				"日常事务：邮件摘要、文档撰写、表格整理、日程与待办",
				"编程协作：改文件、跑测试、审阅 Git 差异并提交",
				"多形态回答：图表、卡片与插件渲染的组件",
				"批量任务：队列持续运行，可暂停、可接管、状态实时可见",
				"能力广场、官方可选插件与并行工作流",
				"统一文件预览与动态推荐安装，含 3D 模型预览",
				"会话迁移五家导入、Git worktree 隔离、Web 远程控制",
				"Codemode、声明式主题、自动化预检、Goal 目标模式",
				"更新中心、首启向导、视频生成插件、Magpie 接入引导",
				"主动澄清：信息不足先确认，再执行",
			],
		},
		en: {
			paragraphs: [
				"Centfox features are built around real work. For daily tasks it summarizes your inbox and drafts replies, writes documents from outline to final draft, cleans and reconciles spreadsheets, turns commitments into calendar entries and checklists, and answers with charts and other rich formats instead of plain text alone.",
				"For coding, Coding mode reads your project, edits files, runs commands and tests, then lays out the Git diff for your review before committing. Batch tasks queue up and run to completion; you can pause or take over at any time, every task's status stays visible, and several workflows can proceed in parallel.",
				"The capability marketplace and extension system let the workspace grow around your habits: save repeatable steps as Skills, add panels, tools and answer components with plugins, or connect existing services over MCP. Core plugins ship with the app; optional official plugins are released independently in the centfox-plugins repository and install on demand, starting with model3d-viewer for GLB, GLTF, OBJ, STL, FBX and PLY. Unified file preview covers chat attachments, agent artifacts, the file manager and the activity panel, with four official viewers included — Office, media, SVG and data — and selections can be sent to the agent. When no local renderer exists, Centfox dynamically recommends a real listed preview plugin from the official source or marketplace, matched by extension and MIME type, and says so honestly when none exists. When information is missing, Centfox asks first instead of guessing wrong and starting over.",
				"New in recent releases: session migration from Claude Code, Codex, Gemini, OpenCode and OpenClaw into continuable sessions; Git worktree isolation with snapshot restore and auto-cleanup; web remote control of the desktop app; Codemode sandboxed scripts orchestrating tool calls; declarative plugin color themes; automation prechecks; Goal mode; an Update Center for client and official plugin updates; a first-run guide with one-click key import; video generation as its own built-in plugin; and a Magpie connection guide in Settings, with magpie-centfox not yet published on npm. Builds are not yet code-signed.",
			],
			points: [
				"Daily work: email summaries, document writing, spreadsheet cleanup, schedules and to-dos",
				"Coding collaboration: edit files, run tests, review Git diffs and commit",
				"Rich answers: charts, cards and plugin-rendered components",
				"Batch tasks: queued, pausable, observable, run to completion",
				"Capability marketplace, official optional plugins and parallel workflows",
				"Unified file preview with dynamic install recommendations, including 3D models",
				"Session migration from five tools, Git worktree isolation, web remote control",
				"Codemode, declarative themes, automation prechecks, Goal mode",
				"Update Center, first-run guide, video generation plugin, Magpie guide",
				"Proactive clarification before acting on missing information",
			],
		},
	},
	"/marketplace": {
		zh: {
			paragraphs: [
				"能力市场把 Centfox 的扩展收在一处：插件给工作台加面板、工具与渠道，Skills 保存常用步骤让 Agent 照着做，MCP 服务连接已有的外部系统，组合包一次装齐一整套能力，官方可选插件由 Aicentos 维护、独立发版，主题用声明式 JSON 换配色。",
				"安装在客户端完成：能力市场里点安装，插件包校验签名与权限后启用，更新与回滚都在更新中心。页面条目运行时拉取官方索引（centfox-official-marketplace、centfox-plugins、centfox-skills、centfox-themes），不用登录就能逛、能搜；看中后在客户端的能力市场里一键安装，版本与作者都标在卡片上。想发布自己的能力，从官方模板写插件、做主题，或把仓库按索引格式登记。",
				"每个分区先展示一部分，点「看全部」展开整区；搜索按名称、描述与作者过滤。卡片链到对应仓库目录，源码、版本与权限声明都可核查。",
			],
			points: [
				"插件、Skills、MCP、组合包、官方可选插件、主题六个分区",
				"条目实时来自官方索引，不写死、不过期",
				"不用登录就能逛，客户端里一键安装",
				"发布入口：插件模板、主题仓库、官方索引登记",
				"安装校验签名与权限，更新回滚在更新中心",
			],
		},
		en: {
			paragraphs: [
				"The marketplace gathers every Centfox extension in one place: plugins add panels, tools and channels, Skills save repeatable steps for the agent to follow, MCP servers connect existing external systems, bundles install a whole capability set at once, official optional plugins are maintained by Aicentos and released independently, and themes restyle the app with declarative JSON.",
				"Installation happens in the app: one click in the marketplace, packages are verified for signature and permissions before enabling, and updates and rollback live in the Update Center. Entries load at runtime from the official indexes (centfox-official-marketplace, centfox-plugins, centfox-skills, centfox-themes). Browse and search without signing in; install in one click from the in-app marketplace, with version and author on every card. To publish your own, start from the plugin template, make a theme, or register your repository in the index format.",
				"Each section previews a few items and expands with View all; search filters by name, description and author. Cards link to the source repository, so code, versions and permission declarations are all checkable.",
			],
			points: [
				"Six sections: plugins, Skills, MCP, bundles, official plugins, themes",
				"Entries load live from the official index — never hardcoded",
				"Browse without signing in, install in one click in the app",
				"Publish via the plugin template, theme repo or index registration",
				"Signed, permission-checked installs; updates and rollback in the Update Center",
			],
		},
	},
	"/pricing": {
		zh: {
			paragraphs: [
				"Centfox 客户端免费、全功能、免账号登录，macOS、Windows、Linux 都能装，遥测硬关，没有使用统计与崩溃上报。花钱的只有模型用量：用 Aicentos 就按 Aicentos 额度按量扣，用自己的服务商就付给服务商，客户端没有订阅档位。",
				"一把 Aicentos Key 双协议接入：Claude 格式走 https://aicentos.com，OpenAI 格式走 https://aicentos.com/v1，预置已配好，粘贴 Key 后模型自动拉取。Key 保存在本机、密钥进系统钥匙串，请求从你的电脑直连服务商，不经 Centfox 服务器转发，导入 Key 总是新增条目不覆盖已有配置。",
				"不用 Aicentos 也行：任意服务商与端点都能加，本地模型也可以，Centfox 不经手你的 Key、不抽模型分成。工作区、会话与文件在本机，在线模型只收到提示词与任务所需内容；旧会话可从五家工具导入，Centfox 会话可导出 Markdown / JSON 搬走，不锁定。构建目前未签名，请只从官网下载页或 GitHub Releases 安装。",
			],
			points: [
				"客户端免费、免账号、遥测硬关",
				"模型按量计费，用量与价格以 aicentos.com 控制台为准",
				"双协议预置，模型自动拉取",
				"Key 本机保存、直连服务商、不经手不抽成",
				"任意服务商与本地模型可接入，不用 Aicentos 也能用",
				"会话可导入可导出，不锁定",
			],
		},
		en: {
			paragraphs: [
				"The Centfox client is free, full-featured and needs no account on macOS, Windows and Linux, with telemetry hard-off — no analytics, no crash reports. Only model usage costs money: Aicentos usage draws on your balance, your own provider bills you directly, and the client has no subscription tiers.",
				"One Aicentos key covers both protocols — Claude format at https://aicentos.com, OpenAI format at https://aicentos.com/v1 — with presets preconfigured and models loaded automatically. Your key stays on your machine with secrets in the system keychain; requests go straight to the provider with no Centfox relay, and key import always adds a new entry.",
				"Aicentos is optional: connect any provider or endpoint, local models included; Centfox never handles your key or takes a cut. Workspaces, sessions and files stay local, online models receive only prompts and task-relevant content, sessions import from five tools and export as Markdown / JSON — no lock-in. Builds are not yet code-signed; install only from the official download page or GitHub Releases.",
			],
			points: [
				"Free client, no account, telemetry hard-off",
				"Models billed by usage; prices follow the aicentos.com console",
				"Both protocols, preconfigured, models loaded automatically",
				"Key stays local, direct to provider, no handling, no cut",
				"Any provider or local model — Aicentos optional",
				"Sessions import and export freely, no lock-in",
			],
		},
	},
	"/download": {
		zh: {
			paragraphs: [
				"Centfox 桌面客户端支持 macOS、Windows 和 Linux，另有手机端。下载页会根据你的设备推荐安装方式：Mac 当前版本提供 Apple Silicon 的 DMG / ZIP（Intel 机型可在历史版本中下载旧版），Windows 提供 x64 的 Inno Setup、MSI 与 ZIP，Linux 提供 x64 的 AppImage、DEB 与 RPM。",
				"安装后填入 Aicentos Key，再选择工作区即可开始。双协议预置已经配好：Claude 格式使用 https://aicentos.com，OpenAI 格式使用 https://aicentos.com/v1，两种格式共用同一凭证，连接后模型自动拉取。",
				"暂时不想安装时，可以直接打开 Web 版在浏览器里配对桌面客户端，远程查看会话、新建任务并跟进进度。安装与更新的细节见使用指南，版本更新记录也会同步发布。",
			],
			points: [
				"macOS：Apple Silicon DMG / ZIP（Intel 见历史版本）",
				"Windows x64：Inno Setup、MSI、ZIP",
				"Linux x64：AppImage、DEB、RPM",
				"另有手机端，填入 Aicentos Key 即可使用",
				"双协议预置与模型自动拉取，粘贴 Key 即用",
				"Web 版免安装：浏览器远程控制桌面客户端",
			],
		},
		en: {
			paragraphs: [
				"The Centfox desktop client runs on macOS, Windows and Linux, with mobile apps as well. The download page suggests an installer for your device: on Mac, current builds are Apple Silicon DMG / ZIP (Intel Macs can use an earlier release); Windows offers x64 Inno Setup, MSI and ZIP; Linux offers x64 AppImage, DEB and RPM.",
				"After installing, enter your Aicentos key and choose a workspace. Both protocol presets are preconfigured — Claude format at https://aicentos.com and OpenAI format at https://aicentos.com/v1 — so both formats share the same credential, and models load automatically once connected.",
				"If you would rather not install yet, open the web app to pair with the desktop client from your browser and remotely check sessions, start tasks and follow progress. See the guide for installation and update details; release notes are published with each version.",
			],
			points: [
				"macOS: Apple Silicon DMG / ZIP (Intel: earlier releases)",
				"Windows x64: Inno Setup, MSI, ZIP",
				"Linux x64: AppImage, DEB, RPM",
				"Mobile apps included; get started with an Aicentos key",
				"Both protocol presets preconfigured, models loaded automatically",
				"No-install web app: remote control from a browser",
			],
		},
	},
	"/about": {
		zh: {
			paragraphs: [
				"Centfox 由 Aicentos 打造，是一台跑在你自己电脑上的桌面 AI Agent：连接自己的模型、工具与数据，始终由你掌控。它基于开源项目二次开发，上游项目采用 Apache-2.0 许可；Aicentos 在此之上加入双协议预置、一键导入 Key、模型自动拉取与 Web 远程控制。",
				"工作台可以按你的习惯扩展：用 Skill 保存常用步骤，用插件添加面板和工具，或通过 MCP 连接已有服务。工作区保存在本机，PDF、笔记、表格与导出文件可以原样加入，不必先整理好文件夹。",
				"数据范围说清楚：使用在线模型时，提示词与任务相关的文件内容会发送给模型服务；工作区本身保存在本机。连接自己的模型与端点时，数据流向由你选择的服务决定。",
			],
			points: [
				"Aicentos 打造的桌面 AI Agent，基于 Apache-2.0 开源项目二次开发",
				"双协议预置、一键导入 Aicentos Key、模型自动拉取",
				"Skill、插件与 MCP 扩展工作台",
				"工作区保存在本机，文件原样加入知识库",
				"在线模型只接收提示词与任务相关的文件内容",
				"Web 版远程控制，离开电脑也能跟进任务",
			],
		},
		en: {
			paragraphs: [
				"Centfox is a desktop AI agent by Aicentos that runs on your own computer: connect your own models, tools and data, and stay in control. It is built on an open-source project under the Apache-2.0 license, with Aicentos adding both protocol presets, one-click key import, automatic model loading and web remote control.",
				"The workspace extends around your habits: save repeatable steps as Skills, add panels and tools with plugins, or connect existing services over MCP. Workspaces are stored locally, and PDFs, notes, tables and exported files can join as they are, without reorganizing folders first.",
				"The data boundary is explicit: with online models, prompts and the file contents relevant to a task are sent to the model service, while the workspace itself stays on your machine. When you connect your own models and endpoints, where data flows is decided by the services you choose.",
			],
			points: [
				"Desktop AI agent by Aicentos, built on an Apache-2.0 open-source project",
				"Both protocol presets, one-click Aicentos key import, automatic model loading",
				"Extend the workspace with Skills, plugins and MCP",
				"Workspaces stored locally; files join the knowledge base as they are",
				"Online models receive only prompts and task-relevant file contents",
				"Web remote control to follow tasks away from your computer",
			],
		},
	},
	"/compare": {
		zh: {
			paragraphs: [
				"Cursor 这类 IDE 内嵌工具离代码最近，补全、内联改写与 diff 都在编辑器里；Claude Code、Codex 这类终端 CLI 轻、快、可脚本化；Centfox 是桌面 Agent，一个工作台同时管代码项目、文档表格、批量与定时任务，适合「交代一件事、看它做完、审阅结果」的工作方式。",
				"模型上不被单一厂商绑定：Centfox 预置 Aicentos 双协议，Claude 格式走 https://aicentos.com，OpenAI 格式走 https://aicentos.com/v1，连接后自动拉取模型，Claude、GPT、Gemini、DeepSeek、Grok 等自由切换，也可以连接自己的模型与端点。",
				"代码之外，Work 模式处理会议纪要、表格、文档与演示文稿，统一文件预览直接打开 Office、媒体与数据文件；会话可在 Git worktree 里隔离运行，旧会话能从 Claude Code、Codex、Gemini、OpenCode、OpenClaw 迁移进来，离开电脑时浏览器打开 Web 版远程操控桌面。Centfox 基于开源 Open Astravia（Apache-2.0）二次开发，构建暂未签名。",
			],
			points: [
				"桌面工作台：代码、文档、表格、批量与定时任务一处处理",
				"一把 Aicentos Key 双协议接入，模型自动拉取、自由切换",
				"会话 Git worktree 隔离、快照恢复与自动清理",
				"五家会话迁移：Claude Code / Codex / Gemini / OpenCode / OpenClaw",
				"Web 版远程控制桌面客户端",
				"Skill、插件与 MCP 扩展，官方可选插件按需安装",
			],
		},
		en: {
			paragraphs: [
				"IDE-embedded tools like Cursor sit closest to the code, with completion, inline edits and diffs in the editor; terminal CLIs like Claude Code and Codex are light, fast and scriptable; Centfox is a desktop agent — one workbench for code projects, documents, spreadsheets, batch and scheduled tasks, built around handing over a task, watching it run, and reviewing the result.",
				"No single-vendor lock-in: both Aicentos protocol presets ship preconfigured, with Claude format at https://aicentos.com and OpenAI format at https://aicentos.com/v1, models loaded automatically — Claude, GPT, Gemini, DeepSeek, Grok and more, or your own models and endpoints.",
				"Beyond code, Work mode handles meeting notes, spreadsheets, documents and decks, unified file preview opens Office, media and data files in place, sessions run isolated in Git worktrees, old sessions migrate in from Claude Code, Codex, Gemini, OpenCode and OpenClaw, and the web app drives the desktop remotely. Centfox is built on the open-source Open Astravia (Apache-2.0); builds are not yet code-signed.",
			],
			points: [
				"Desktop workbench for code, documents, spreadsheets, batch and scheduled tasks",
				"One Aicentos key, both protocols, models loaded automatically",
				"Git worktree session isolation with snapshots and auto-cleanup",
				"Session migration from Claude Code, Codex, Gemini, OpenCode and OpenClaw",
				"Web remote control of the desktop client",
				"Skills, plugins and MCP, with optional official plugins on demand",
			],
		},
	},
	"/session-migration": {
		zh: {
			paragraphs: [
				"换工具最怕丢上下文。Centfox 并行扫描本机五家 Agent 的会话记录：Claude Code（~/.claude/projects）、Codex（~/.codex/sessions）、Gemini（~/.gemini/tmp 下的项目聊天记录）、OpenCode（本地 SQLite 数据库）与 OpenClaw。扫描只读，不改动源文件。",
				"在「设置 → 存储空间 → 会话迁移」里按来源筛选、搜索、勾选，先预览前 30 条再批量导入。用户与助手消息、思考、工具调用与结果都会映射，注入的伪消息被剥掉，认不出的内容块降级为文本保留原文。导入后是能继续对话的 Centfox 会话，去重台账防重复，删掉后可再导。",
				"Centfox 自己的会话也能搬家：单条导出 Markdown 或 JSON，批量导出带元数据的会话包，换电脑导入同一文件，指纹去重、冲突可选跳过或复制，单条失败不影响其余。",
			],
			points: [
				"五家并行扫描：Claude Code / Codex / Gemini / OpenCode / OpenClaw",
				"只读扫描，不改动源会话文件",
				"筛选、搜索、预览后选择导入",
				"导入后可继续对话，工具调用与结果一并映射",
				"去重台账防重复，删后可再导",
				"自有会话 Markdown / JSON 导出与批量会话包",
			],
		},
		en: {
			paragraphs: [
				"Switching tools usually means losing context. Centfox scans five agents' local session stores in parallel: Claude Code (~/.claude/projects), Codex (~/.codex/sessions), Gemini (project chats under ~/.gemini/tmp), OpenCode (its local SQLite database) and OpenClaw. Scanning is read-only; source files are untouched.",
				"Under Settings → Storage → Session migration, filter by source, search, select, preview the first 30 messages, then import in batch. Messages, thinking, tool calls and results are mapped, injected pseudo-messages stripped, unrecognized blocks degraded to text with the original preserved. Imports land as continuable sessions, with a dedupe ledger and re-import after deletion.",
				"Centfox sessions move machines too: export one as Markdown or JSON, or a batch package with metadata, and import the same file elsewhere with fingerprint dedupe, skip-or-copy conflicts, and per-session failure isolation.",
			],
			points: [
				"Five sources scanned in parallel",
				"Read-only scan; source files untouched",
				"Filter, search and preview before importing",
				"Continuable sessions with tool calls and results mapped",
				"Dedupe ledger; re-import after deletion",
				"Markdown / JSON export and batch session packages",
			],
		},
	},
	"/worktree": {
		zh: {
			paragraphs: [
				"多个 Agent 会话同时改同一个项目，最怕互相踩文件。Centfox 让会话在独立 Git worktree 里运行：新建会话时选已有 worktree、现建一个，或直接从打开的 PR 开始，分支名可交给 AI 按第一条消息起名，侧栏与标题显示「项目 / 分支」。",
				"收尾在项目详情里集中管理：改动应用回项目目录，应用后可撤销一次，冲突交给 Agent 在新会话里合并。删除 worktree 时可留快照，之后会话能恢复到原路径，已提交、未提交、新增与删除的文件都在。",
				"「设置 → 存储」按闲置时长或数量自动清理自建 worktree，清理前留快照，不动运行中与置顶会话；闲置会话可在项目目录与 worktree 间搬移，改动原样保留，手机端显示分支、已删除时说明原因。",
			],
			points: [
				"新建会话选 worktree、现建或从 PR 开始",
				"AI 按首条消息起名分支，侧栏显示项目 / 分支",
				"应用回项目目录，可撤销一次",
				"冲突交给 Agent 在新会话合并",
				"删除留快照，会话可恢复",
				"按闲置时长或数量自动清理",
			],
		},
		en: {
			paragraphs: [
				"Parallel agent sessions editing one project step on each other's files. Centfox runs sessions in isolated Git worktrees: pick an existing one, create one on send, or start from an open PR, with AI naming the branch from your first message and project / branch shown in the sidebar and title.",
				"Wrap-up is managed in project details: apply changes back to the project directory, undo that apply once, and hand conflicts to the agent in a new session. Deleting a worktree can leave a snapshot its session later restores, committed, uncommitted, new and deleted files intact.",
				"Settings → Storage auto-cleans idle Centfox worktrees by age or count, always with a snapshot, never touching running or pinned sessions; idle sessions move between project folder and worktree with changes intact, and mobile shows the branch or why a deleted worktree is gone.",
			],
			points: [
				"Pick, create, or start from a PR",
				"AI-named branches; project / branch in the sidebar",
				"Apply back to the project, undo once",
				"Conflicts handed to the agent",
				"Snapshot on delete, restorable from the session",
				"Auto-cleanup by age or count",
			],
		},
	},
	"/remote-control": {
		zh: {
			paragraphs: [
				"离开电脑也不用断线。浏览器打开 Web 版（app.centfox.aicentos.com），输入桌面端连接码、粘贴配对链接，或扫官网首页二维码一键授权（链接 10 分钟有效），就能远程操控桌面上的 Centfox，任务仍跑在自己的机器上。配对凭证保存在浏览器本地，多标签页只有一个接管连接。",
				"远程能查看带状态徽标的会话列表并筛选搜索，能新建会话、发消息、传附件与粘贴图片，离线消息排队、恢复后自动发出；文件只读预览，远程桌面可看可操作，页面打开时本地通知提醒任务完成。",
				"连接经中继建立，远程桌面走 WebRTC 并配 TURN 穿透；工作区与文件始终在你的电脑上，在线模型只收到提示词与任务所需内容。真 Web Push 尚未上线，通知目前只在页面打开时出现。",
			],
			points: [
				"连接码 / 配对链接 / 扫码一键授权",
				"会话状态、筛选与搜索",
				"新建任务、附件与图片粘贴、离线排队",
				"文件只读预览与远程桌面",
				"任务仍跑在自己的机器上",
				"PWA 外壳，可添加到主屏幕",
			],
		},
		en: {
			paragraphs: [
				"Leave your desk without dropping the thread. Open the web app (app.centfox.aicentos.com), enter the desktop connection code, paste a pairing link, or scan the homepage QR code for one-click authorization (links live 10 minutes), and drive desktop Centfox remotely while tasks still run on your own machine. Credentials stay in the browser; one tab holds the connection.",
				"Remotely you get session status chips with filter and search, new sessions, messages, attachments and image paste, an offline queue that flushes on reconnect, read-only file preview, a controllable remote desktop, and local notifications while the page is open.",
				"Connections run through a relay, remote desktop over WebRTC with TURN; workspaces and files stay on your computer and online models receive only prompts and task-relevant content. True Web Push is not live yet — notifications appear while the page is open.",
			],
			points: [
				"Connection code, pairing link or QR authorization",
				"Session status, filter and search",
				"New tasks, attachments, image paste, offline queue",
				"Read-only file preview and remote desktop",
				"Tasks still run on your own machine",
				"PWA shell, add to home screen",
			],
		},
	},
};

function escape(text: string) {
	return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
}

function snapshotSection(lang: "zh" | "en", heading: string | null, snapshot: Snapshot, extra: string) {
	const { paragraphs, points } = snapshot[lang];
	return [
		'<section lang="' + (lang === "zh" ? "zh-CN" : "en") + '">',
		...(heading ? ["<h2>" + escape(heading) + "</h2>"] : []),
		...paragraphs.map((paragraph) => "<p>" + escape(paragraph) + "</p>"),
		"<p>" + escape(extra) + "</p>",
		(lang === "zh" ? "<h2>功能要点</h2>" : "<h3>Highlights</h3>"),
		"<ul>" + points.map((point) => "<li>" + escape(point) + "</li>").join("") + "</ul>",
		"</section>",
	];
}

export function renderPage(template: string, path: RoutePath) {
	const page = pageInfo(path, "zh");
	const title = escape(page.title);
	const description = escape(page.description);
	// OG/Twitter 分享图用 1200×630 PNG（webp 部分平台不认）；hero.webp 仍作站内展示图。
	const image = SITE_URL + "/og.png";
	const metadata = [
		'<title>' + title + '</title>',
		'<meta name="description" content="' + description + '">',
		'<link rel="canonical" href="' + page.url + '">',
		'<link rel="alternate" hreflang="zh-CN" href="' + page.url + '?lang=zh">',
		'<link rel="alternate" hreflang="en" href="' + page.url + '?lang=en">',
		'<link rel="alternate" hreflang="x-default" href="' + page.url + '">',
		'<link rel="alternate" type="application/rss+xml" title="Centfox Changelog" href="' + SITE_URL + '/changelog/rss.xml">',
		'<link rel="alternate" type="text/markdown" href="' + page.markdown + '">',
		'<meta property="og:url" content="' + page.url + '">',
		'<meta property="og:type" content="website">',
		'<meta property="og:site_name" content="Centfox">',
		'<meta name="twitter:card" content="summary_large_image">',
		'<meta property="og:image:width" content="1200">',
		'<meta property="og:image:height" content="630">',
		'<meta property="og:image:type" content="image/png">',
		'<meta property="og:image:alt" content="Centfox — 主流大模型，一个客户端全接">',
		...Object.entries({ title, description, image }).flatMap(([key, value]) => [
			'<meta property="og:' + key + '" content="' + value + '">',
			'<meta name="twitter:' + key + '" content="' + value + '">',
		]),
		'<script type="application/ld+json" id="page-schema">' + page.schema + '</script>',
	];
	const links = ROUTES.map((route) => '<a href="' + route + '">' + escape(ROUTE_META[route].zh.title) + '</a>');
	const details = guide(path);
	const snapshot = SNAPSHOTS[path];
	const guideLinks = LONG_GUIDES.map(
		(item) =>
			'<li><a href="' + longGuideUrl(item.slug) + '">' + escape(item.zh) + "</a> · " +
			'<a href="' + longGuideUrl(item.slug) + '" lang="en">' + escape(item.en) + "</a></li>",
	);
	const summary = [
		'<main><h1>' + title + '</h1>',
		'<p>' + description + '</p>',
		...snapshotSection("zh", null, snapshot, details.zh),
		...snapshotSection("en", ROUTE_META[path].en.title, snapshot, details.en),
		"<section><h2>深度指南 / Guides</h2><ul>" + guideLinks.join("") + "</ul></section>",
		'<nav>' + links.join(" · ") +
			' · <a href="/download">下载 Centfox</a>' +
			' · <a href="' + SITE_URL + '/docs">使用文档</a>' +
			' · <a href="' + details.href + '">使用指南</a>' +
			' · <a href="https://app.centfox.aicentos.com">Web 版</a></nav></main>',
	];
	return template.replace("<!-- page-meta -->", () => metadata.join("\n"))
		.replace("<!-- page-summary -->", () => summary.join("\n"));
}


export interface ReleasePageEntry {
	version: string;
	/** 发布说明 Markdown 正文（.github/release-notes/v<version>.md）。 */
	body: string;
	date?: string;
}

function notesSummary(entry: ReleasePageEntry, lang: "zh" | "en"): string {
	const first = parseReleaseNotes(entry.body, lang)[0]?.items[0];
	const text = first ? [first.lead, first.text].filter(Boolean).join(" ") : "";
	const fallback =
		lang === "zh"
			? `Centfox v${entry.version} 的更新内容与 macOS、Windows、Linux 安装包下载。`
			: `What's new in Centfox v${entry.version}, with macOS, Windows and Linux installer downloads.`;
	const summary = text || fallback;
	return summary.length > 180 ? summary.slice(0, 177) + "…" : summary;
}

function notesHtml(entry: ReleasePageEntry, lang: "zh" | "en", heading: string): string[] {
	const sections = parseReleaseNotes(entry.body, lang);
	return [
		'<section lang="' + (lang === "zh" ? "zh-CN" : "en") + '">',
		"<h2>" + escape(heading) + "</h2>",
		...sections.flatMap((section) => [
			...(section.title ? ["<h3>" + escape(section.title) + "</h3>"] : []),
			"<ul>" +
				section.items
					.map(
						(item) =>
							"<li>" +
							(item.lead ? "<strong>" + escape(item.lead) + "</strong> " : "") +
							escape(item.text) +
							"</li>",
					)
					.join("") +
				"</ul>",
		]),
		"</section>",
	];
}

/** 每版本独立页的静态 HTML：meta/JSON-LD 与中英更新日志、平台下载、上下版导航一次生成。 */
export function renderVersionPage(
	template: string,
	entry: ReleasePageEntry,
	neighbors: { newer?: string; older?: string } = {},
) {
	const page = versionPageInfo(entry.version, "zh", notesSummary(entry, "zh"));
	const title = escape(page.title);
	const description = escape(page.description);
	const image = SITE_URL + "/og.png";
	const metadata = [
		"<title>" + title + "</title>",
		'<meta name="description" content="' + description + '">',
		'<link rel="canonical" href="' + page.url + '">',
		'<link rel="alternate" hreflang="zh-CN" href="' + page.url + '?lang=zh">',
		'<link rel="alternate" hreflang="en" href="' + page.url + '?lang=en">',
		'<link rel="alternate" hreflang="x-default" href="' + page.url + '">',
		'<link rel="alternate" type="application/rss+xml" title="Centfox Changelog" href="' + SITE_URL + '/changelog/rss.xml">',
		'<meta property="og:url" content="' + page.url + '">',
		'<meta property="og:type" content="website">',
		'<meta property="og:site_name" content="Centfox">',
		'<meta name="twitter:card" content="summary_large_image">',
		'<meta property="og:image:width" content="1200">',
		'<meta property="og:image:height" content="630">',
		'<meta property="og:image:type" content="image/png">',
		'<meta property="og:image:alt" content="Centfox — 主流大模型，一个客户端全接">',
		...Object.entries({ title, description, image }).flatMap(([key, value]) => [
			'<meta property="og:' + key + '" content="' + value + '">',
			'<meta name="twitter:' + key + '" content="' + value + '">',
		]),
		'<script type="application/ld+json" id="page-schema">' + page.schema + "</script>",
	];
	const downloads = githubReleaseAssets(entry.version)
		.map((asset) => '<li><a href="' + asset.url + '">' + escape(asset.name) + "</a></li>")
		.join("");
	const nav = [
		'<a href="/download">全部版本 / All versions</a>',
		...(neighbors.newer
			? ['<a href="' + versionPath(neighbors.newer) + '/">下一版 v' + neighbors.newer + " / Next</a>"]
			: []),
		...(neighbors.older
			? ['<a href="' + versionPath(neighbors.older) + '/">上一版 v' + neighbors.older + " / Previous</a>"]
			: []),
	].join(" · ");
	const summary = [
		"<main><h1>Centfox v" + entry.version + "</h1>",
		"<p>" + description + "</p>",
		...(entry.date ? ["<p>" + escape(entry.date) + "</p>"] : []),
		...notesHtml(entry, "zh", "更新内容"),
		...notesHtml(entry, "en", "What's new"),
		"<section><h2>下载安装包 / Download installers</h2><ul>" + downloads + "</ul></section>",
		"<nav>" + nav + "</nav></main>",
	];
	return template
		.replace("<!-- page-meta -->", () => metadata.join("\n"))
		.replace("<!-- page-summary -->", () => summary.join("\n"));
}

export interface ChangelogEntry {
	version: string;
	date: string;
	summary: string;
}

export function resources(changelog: ChangelogEntry[] = [], lastmod = new Date().toISOString().slice(0, 10), releases: ReleasePageEntry[] = []) {
	const docs = SITE_URL + "/docs";
	const files = new Map<string, string>();
	const index = ["# Centfox", "", "> Aicentos 桌面 AI Agent · Desktop AI agent by Aicentos", ""];
	const pages: string[] = [];
	for (const path of ROUTES) {
		const { title, description, url, markdown } = pageInfo(path, "zh");
		const en = ROUTE_META[path].en;
		const details = guide(path);
		const content = [
			"# " + title, description, details.zh, "## " + en.title, en.description, details.en,
			"[Centfox](" + url + ") · [使用指南 / Guide](" + details.href + ")", "",
		].join("\n\n");
		files.set(new URL(markdown).pathname, content);
		pages.push(content);
		index.push("- [" + title + "](" + markdown + "): " + description);
	}
	index.push("", "## 深度指南 / Guides", "",
		...LONG_GUIDES.map((item) =>
			"- [" + item.zh + "](" + longGuideUrl(item.slug) + "): " + item.zhDescription +
			" / [" + item.en + "](" + longGuideUrl(item.slug) + "): " + item.enDescription));
	if (releases.length > 0) {
		index.push("", "## 版本与更新 / Versions & changes", "",
			"- [更新日志 RSS](" + SITE_URL + "/changelog/rss.xml): 每版更新订阅 / release feed",
			...releases.map((entry) =>
				"- [Centfox v" + entry.version + "](" + SITE_URL + versionPath(entry.version) + "/): " +
				notesSummary(entry, "zh") + " / " + notesSummary(entry, "en")));
	}
	index.push("", "## 文档 / Documentation", "", "- [产品说明](" + SITE_URL + "/llms-full.txt)",
		"- [文档目录](" + docs + "/llms.txt)", "- [English docs](" + docs + "/llms.txt?lang=en)",
		"- [文档全文](" + docs + "/llms-full.txt)", "");
	files.set("/llms.txt", index.join("\n"));
	files.set("/llms-full.txt", [
		...pages,
		...releases.map((entry) =>
			["# Centfox v" + entry.version, notesSummary(entry, "zh"), notesSummary(entry, "en"),
				"[版本页 / Release page](" + SITE_URL + versionPath(entry.version) + "/)", ""].join("\n\n")),
	].join("---\n\n"));
	files.set("/download/releases.json", JSON.stringify(releases));
	files.set("/robots.txt", ["User-agent: *", "Allow: /", "Disallow: /docs/api/", "",
		"Sitemap: " + SITE_URL + "/sitemap.xml", "Sitemap: " + docs + "/sitemap.xml", ""].join("\n"));
	files.set("/sitemap.xml", [
		'<?xml version="1.0" encoding="UTF-8"?>',
		'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
		...ROUTES.map((route) =>
			"  <url><loc>" + SITE_URL + route + "</loc><lastmod>" + lastmod + "</lastmod>" +
			'<xhtml:link rel="alternate" hreflang="zh-CN" href="' + SITE_URL + route + '?lang=zh"/>' +
			'<xhtml:link rel="alternate" hreflang="en" href="' + SITE_URL + route + '?lang=en"/>' +
			'<xhtml:link rel="alternate" hreflang="x-default" href="' + SITE_URL + route + '"/></url>'),
		...releases.map((entry) => {
			const url = SITE_URL + versionPath(entry.version) + "/";
			return "  <url><loc>" + url + "</loc><lastmod>" + (entry.date ?? lastmod) + "</lastmod>" +
				'<xhtml:link rel="alternate" hreflang="zh-CN" href="' + url + '?lang=zh"/>' +
				'<xhtml:link rel="alternate" hreflang="en" href="' + url + '?lang=en"/>' +
				'<xhtml:link rel="alternate" hreflang="x-default" href="' + url + '"/></url>';
		}),
		"</urlset>", "",
	].join("\n"));
	files.set("/changelog/rss.xml", [
		'<?xml version="1.0" encoding="UTF-8"?>',
		'<rss version="2.0"><channel>',
		"<title>Centfox Changelog</title>",
		"<link>" + SITE_URL + "/download</link>",
		"<description>Centfox 版本更新 / Release updates</description>",
		"<language>zh-CN</language>",
		...(releases.length > 0
			? releases.map((entry) => {
					const url = SITE_URL + versionPath(entry.version) + "/";
					const items = parseReleaseNotes(entry.body, "zh").flatMap((section) => section.items);
					const description = items
						.map((item) => [item.lead, item.text].filter(Boolean).join(" "))
						.join("\n") || notesSummary(entry, "zh");
					return "<item><title>Centfox v" + escape(entry.version) + " 更新</title>" +
						"<link>" + url + "</link>" +
						'<guid isPermaLink="true">' + url + "</guid>" +
						(entry.date
							? "<pubDate>" + new Date(entry.date + "T00:00:00Z").toUTCString() + "</pubDate>"
							: "") +
						"<description>" + escape(description) + "</description></item>";
				})
			: changelog.map((entry) =>
					"<item><title>Centfox " + escape(entry.version) + "</title>" +
					"<link>" + SITE_URL + "/download</link>" +
					"<guid isPermaLink=\"false\">centfox-" + escape(entry.version) + "</guid>" +
					"<pubDate>" + new Date(entry.date + "T00:00:00Z").toUTCString() + "</pubDate>" +
					"<description>" + escape(entry.summary) + "</description></item>")),
		"</channel></rss>", "",
	].join("\n"));
	return files;
}
