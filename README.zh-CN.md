> **Centfox** 是 [Aicentos](https://aicentos.com) 的桌面 AI Agent，基于
> [Open Astravia](https://github.com/maomaochong-ai/open-astravia)（Apache-2.0）二次开发。
> 内置 Aicentos 服务商预置：在设置里粘贴你的 Aicentos API Key（在 https://aicentos.com 获取）
> 即可自动拉取模型列表，支持 Claude 格式（`https://aicentos.com`，不带 /v1）与
> OpenAI 格式（`https://aicentos.com/v1`）。上游版权与许可声明保留在下方及 [NOTICE](NOTICE) 中，
> 以下为 Centfox 原始文档。

<p align="center">
  <img src="docs/assets/banner-zh.webp" alt="Centfox">
</p>

<h1 align="center">Centfox</h1>

<p align="center">
  面向真实工作的桌面 AI Agent——本地优先、可扩展、由你掌控。
</p>

<p align="center">
  <a href="https://centfox.aicentos.com"><img src="https://img.shields.io/badge/官网-centfox.aicentos.com-0b7285" alt="官方网站"></a>
  <a href="https://centfox.aicentos.com/docs"><img src="https://img.shields.io/badge/文档-centfox.aicentos.com-f06449" alt="文档站"></a>
  <img src="https://img.shields.io/badge/平台-macOS%20%7C%20Windows%20%7C%20Linux-lightgrey" alt="macOS、Windows 与 Linux">
</p>

<p align="center">
  <b>简体中文</b> ·
  <a href="README.md">English</a> ·
  <a href="https://centfox.aicentos.com/download">下载</a> ·
  <a href="https://centfox.aicentos.com/docs/getting-started/">快速开始</a> ·
  <a href="CONTRIBUTING.zh-CN.md">参与贡献</a>
</p>

---

Centfox 把模型、项目文件、本机工具和可复用能力放进同一个桌面工作区。它适用于编码、文档、数据、研究、创意生产和可重复的工作流，同时让工作继续发生在你选择的环境里。

它不只是聊天界面：Centfox 能读懂工作区、在可见的权限边界内调用工具、交付真实文件，并把整条执行轨迹留给你复核。

<p align="center">
  <img src="docs/assets/screenshot-main.webp" alt="Centfox">
</p>

## 为什么选择 Centfox

| | 意味着什么 |
|---|---|
| **本地优先的工作区** | 项目、会话、文件和执行过程都留在你选择的环境中。 |
| **一把 Aicentos Key** | 填入 Aicentos API Key 即可使用平台全部模型，Claude 与 OpenAI 两种格式已预置；也可以连接其他 Provider 或本地推理服务。 |
| **真实工具与产物** | 代码、文档、表格、媒体、命令和生成文件在同一条任务流里完成。 |
| **过程可复核** | 工具调用、计划、权限、进度、结果和恢复路径始终可见。 |
| **方法可复用** | 用技能、MCP、插件、主题、知识库、批量任务和自动化持续积累能力。 |
| **开放的客户端栈** | 桌面端、CLI、SDK、插件系统、主题、移动端和 IM 网关都在本仓库开发。 |

## 从这里开始

| 我想… | 从这里开始 |
|---|---|
| 装上就用 | [下载 macOS、Windows 或 Linux 客户端](https://centfox.aicentos.com/download)，再按[安装与更新](https://centfox.aicentos.com/docs/getting-started/installation-and-updates/)完成首次设置。 |
| 跑通一个真实任务 | 跟着[运行第一个任务](https://centfox.aicentos.com/docs/getting-started/first-task/)走一遍。 |
| 理解产品边界 | 读[使用指南概览](https://centfox.aicentos.com/docs/product/overview/)与[安全与数据边界](https://centfox.aicentos.com/docs/reference/security-and-data/)。 |
| 让任务自己跑 | 从[批量任务](https://centfox.aicentos.com/docs/product/batch-tasks/)和[自动化](https://centfox.aicentos.com/docs/product/automation/)开始。 |
| 开发扩展 | 在[技能、MCP、插件、主题、SDK、RPC、CLI](https://centfox.aicentos.com/docs/developers/overview/)之间选一条路径。 |
| 参与代码开发 | 读 [`QUICKSTART.zh-CN.md`](QUICKSTART.zh-CN.md) 与 [`CONTRIBUTING.zh-CN.md`](CONTRIBUTING.zh-CN.md)。 |

### 从源码运行（需仓库访问权限）

需要 **Bun 1.3+** 与 **Node.js 20+**。

```bash
git clone https://github.com/aicentos/centfox.git
cd centfox
git switch centfox
bun install
cd apps/desktop
bun run dev
```

开发中的应用默认使用 `~/.centfox-dev`，不会动正式安装版位于 `~/.centfox` 的数据。仓库根目录的 `bun run dev` 只监听核心库，不会启动 Electron。完整的环境准备与校验命令见 [`QUICKSTART.zh-CN.md`](QUICKSTART.zh-CN.md)。

## 可以用它做什么

- **在项目与会话里工作。** 任务历史、文件、上下文、产物和执行详情放在一起，随时回到上一次的现场。
- **用本机与外部工具。** 新会话默认在沙盒中运行工具；运行命令、读写文件、连接 MCP 服务、操作真实浏览器，越出项目的操作逐次征求同意。
- **处理专业产物。** 预览和编辑源码、PDF、Office 文件、表格、图片、音视频、SVG，以及在设计画布上生成可运行的界面。
- **放大已经跑通的流程。** 同一提示扇出到多个目录做[批量任务](https://centfox.aicentos.com/docs/product/batch-tasks/)，或交给[自动化](https://centfox.aicentos.com/docs/product/automation/)按天、按小时执行，也可以用[蜂巢协作](https://centfox.aicentos.com/docs/product/swarm/)拆工。
- **复用组织知识。** 把本地资料做成[知识库](https://centfox.aicentos.com/docs/product/knowledge-base/)，从[能力市场](https://centfox.aicentos.com/docs/product/abilities/)安装技能、MCP、插件与套装。
- **离开电脑也继续。** 通过 IM 网关接入飞书、钉钉、企业微信等渠道，或用[手机](https://centfox.aicentos.com/docs/product/remote-control/)接着看这台电脑上的会话。

产品文档里有每一类工作的完整任务指南：[浏览全部产品能力](https://centfox.aicentos.com/docs/product/overview/)。

## 蜂巢协作

把一件大事交给一个 Agent，让它带队完成。正在和你对话的 Agent 就是**蜂后**：它拆分任务，派出几只**工蜂**同时干活，检查结果，再向你汇报。

<p align="center">
  <img src="apps/docs-site/public/images/product/swarm-card-zh.webp" width="80%" alt="对话里的蜂群卡片，列出四项任务、负责的工蜂和整体进度">
</p>

- **不用提前设置。** 派几只工蜂、各做什么，都由蜂后按任务决定。Centfox 觉得任务合适时会自己开蜂群，你也可以输入 `/` 选择**蜂巢协作任务**。
- **工蜂之间会沟通。** 它们在公开的留言板上互相提问和回复，每一条你都能看到。
- **不会互相覆盖文件。** 默认每只工蜂在自己的副本里改，改好后由蜂后合回你的项目。蜂群结束前，合回的改动都能撤销。
- **随时可以插手。** 想改要求就告诉蜂后，想找某只工蜂就 `@` 它，也可以暂停整个蜂群。
- **好用的分工可以存下来。** 用大白话写成蜂巢技能，下次用 `/` 直接调用。

<p align="center">
  <img src="apps/docs-site/public/images/product/swarm-panel-zh.webp" alt="蜂群面板的三个视图：概览里是目标和任务，留言板里是工蜂之间的消息，蜂巢图里是每只工蜂的状态">
</p>

适合能拆成几块、各做各的任务，比如调研对比、多页面设计、同时涉及页面和服务端的功能。每只工蜂都会消耗模型用量，小改动交给一个 Agent 更快也更省。详见[蜂巢协作指南](https://centfox.aicentos.com/docs/product/swarm/)。

## Git 与代码审查

不用离开会话，就能看清智能体改了什么、写好提交信息并提交。

<p align="center">
  <img src="docs/assets/git-graph.webp" alt="Centfox">
</p>

- **AI 写提交信息。** 点提交框里的 ✨，Centfox 会按你的 diff 生成提交信息：先遵循项目里的 `AGENTS.md` / `CLAUDE.md`，其次是你自己的模板，并贴着最近几次提交的风格写。随时可以停下或改结果，用哪个模型在设置里选。它不会往侧栏里塞一个会话。
- **按轮审查。** 只列上一轮真正改过的文件，逐个还原或恢复，在具体行上留意见，再把所有意见一次性发回给智能体。
- **日常 Git 一个面板搞定。** 暂存、丢弃、解冲突、提交、修补、拉取、推送；切换分支与提交也能在会话顶栏完成。
- **提交图。** 浏览本地与远端分支，点开任意提交看它的文件与 diff；右键可以新建分支、检出或重置，检出与重置会先弹确认。

目前还不支持只暂存一个文件的一部分，这类操作请用内置终端。

### GitHub 工作台

装上 GitHub 工作台插件，不用离开 Centfox 就能处理 Issue 和 PR。它不是预装的：点侧栏的 **能力**，在能力市场里搜索 **GitHub 工作台**，添加即可。

<p align="center">
  <img src="docs/assets/github-workbench.webp" width="49%" alt="Centfox">
  <img src="docs/assets/github-repository.webp" width="49%" alt="Centfox">
</p>

- **一眼看到要处理的事。** 等你审阅的 PR、你自己 CI 失败或被要求修改的 PR、提到你的和分配给你的，都在一个列表里。
- **直接交给 AI。** 分诊 Issue、起草回复、审阅 PR、修 CI，都会在本地克隆目录里新开一个会话。插件会要求 AI 先出草稿，等你确认再发布、合并或推送。
- **仓库信息就在代码旁边。** GitHub 标签页显示仓库数据、当前分支的 PR 和检查结果，以及全部 Issue，还能让 AI 起草 PR。
- **改动前先确认。** 在工作台里评论、批准、合并、加标签和关闭，都会先显示将要执行的命令。

需要安装 [GitHub CLI](https://cli.github.com/)，用 `gh auth login` 登录。

## 远程开发

把 SSH 主机上的一个目录当作项目打开。智能体的命令、文件编辑与搜索都在那台机器上跑，模型密钥与会话历史则留在你自己的电脑上。

<p align="center">
  <img src="docs/assets/remote-development.webp" alt="Centfox">
</p>

- **复用你现有的 SSH 配置。** 终端里 `ssh host` 能通，Centfox 就能连。可以从 `~/.ssh/config` 导入别名，跳板机照旧生效。
- **把远端端口映射到本机。** 端口面板列出主机上在跑的服务及其进程、命令行与启动时间；点一下就能映射，并在内置浏览器里预览，也可以直接停掉占着端口的进程。
- **主机上的终端。** 会话终端直接开在远端项目目录里，Git 面板也作用于远端仓库。
- **后台任务不会断。** 只要主机上能跑 Centfox 的小 helper，智能体起的 dev server 就不会因为连接断开而一起死。

远端主机需要 Linux 或 macOS，本机可以从 macOS、Windows、Linux 连过去。远程项目没有沙箱，命令以你登录账号的权限执行。详见[平台支持](https://centfox.aicentos.com/docs/reference/compatibility/)。

## 设计画布

设计画布内置在桌面应用里。说清你要哪些界面，Centfox 会把它们并排铺开；每个画框都是真实的 React 页面，而不是一张图。

<p align="center">
  <img src="docs/assets/design-gallery.webp" width="49%" alt="Centfox">
  <img src="docs/assets/design-canvas.webp" width="49%" alt="Centfox">
</p>

- **不只做 App 页面。** 手机、手表、桌面界面，落地页、幻灯片、海报都能做，尺寸可以混在同一份设计里。
- **指哪改哪。** 选中一个画框或具体元素再说要求，也可以在画布上打备注交给 Centfox 逐条处理。
- **能点着走。** 切到交互模式，就能按预设设备尺寸沿着界面之间的真实链接点下去。
- **回到任意版本。** 每次改完自动存一个版本，还原某个版本时当前状态也会先存下来。
- **带走成品。** 可以导出图片、PDF 或渲染图，也可以发一个 `.astd` 分享包；设计本身就是一堆源码文件，能直接进 Git。

从侧栏的「设计」进去，可以从空白设计或现成风格开始。详见 [设计画布使用指南](https://centfox.aicentos.com/docs/product/design/)。

### 多设备设计

设计画布也能做多设备设计，画框按各自的屏幕尺寸来。

**手表**

<p align="center">
  <img src="docs/assets/design-watch-sleep.webp" width="49%" alt="Centfox">
  <img src="docs/assets/design-watch-recorder.webp" width="49%" alt="Centfox">
</p>

**iPad 与 iPhone**

<p align="center">
  <img src="docs/assets/design-ipad-meeting.webp" width="72%" alt="Centfox">
  <img src="docs/assets/design-iphone-community.webp" width="25%" alt="Centfox">
</p>

### Logo 设计

Logo 和应用图标也可以用设计画布来做。

<p align="center">
  <img src="docs/assets/design-logo-play.webp" width="49%" alt="Centfox">
  <img src="docs/assets/design-logo-hexagon.webp" width="49%" alt="Centfox">
</p>

## 自动化与批量任务

一个任务在普通会话里跑通之后，可以让它定时执行，也可以一次用到很多个目录上。


**自动化：一个任务，按时执行**

- **时间随你定。** 可以只执行一次，也可以每隔几分钟、每小时、每天、每周、每月执行，或者写 cron 表达式。
- **新会话或接着聊。** 每次可以新建会话，也可以在同一个会话里接着运行，保留上下文。
- **结果发到聊天里。** 可以发到 IM 对话，也可以通过 Webhook 发给群机器人。
- **执行情况有记录。** 历史里能看到成功、失败、跳过和错过的执行，点开就是对应的会话。

**批量任务：一份提示词，处理很多目录**

- **每个目录一个独立会话。** 提示词、模型和超时只设一次，同时跑几个由你定。
- **检查文件是否真的生成。** 写明每个目录必须产出哪些文件，文件齐了才算完成。
- **只重跑失败的。** 重置失败的目录，已完成的不受影响。

自动化在你的电脑上执行，需要 Centfox 开着、电脑没有睡眠。错过的执行会记录下来，但不会补跑。详见[自动化](https://centfox.aicentos.com/docs/product/automation/)和[批量任务](https://centfox.aicentos.com/docs/product/batch-tasks/)指南。

## 插件系统

插件可以给 Centfox 增加新的页面、面板和 Agent 工具。点侧栏的 **能力** 就能找到，技能、MCP 连接器和套装也在这里。

<p align="center">
  <img src="docs/assets/abilities.webp" width="49%" alt="Centfox">
  <img src="docs/assets/plugin-detail.webp" width="49%" alt="Centfox">
</p>

- **不只扩展对话。** 插件可以增加整页视图、活动面板和底部面板、文件预览、消息卡片和顶栏按钮。
- **给 Agent 加本事。** 插件可以注册工具和 Hook，也可以自带技能和 MCP 服务，还能接入模型、图像、视频和 OCR 服务。
- **权限由你批准。** 插件要声明自己需要什么权限，启用时由你授权，之后也能随时查看。
- **可以用自己的来源。** 把 GitHub 仓库添加为能力来源，私有仓库也行；也可以直接导入 `.centfoxpkg` 文件。

Git、设计画布和内置浏览器本身也是插件。客户端预置的插件还包括图表、Office/媒体/SVG 预览、插件工作台、内容创作与动作录制等，它们与第三方插件走同一套扩展点。

## 扩展模型

Centfox 把扩展分成几层，简单的工作流不必写成一个完整插件：

| 扩展 | 用来做什么 | 指南 |
|---|---|---|
| **技能** | 教 Agent 一套可重复的方法或领域流程。 | [能力](https://centfox.aicentos.com/docs/product/abilities/) |
| **MCP** | 用标准协议接入外部工具与数据。 | [MCP 连接器](https://centfox.aicentos.com/docs/product/mcp/) |
| **插件** | 扩展桌面界面、文件、消息、Agent 工具与宿主动作。 | [插件开发](https://centfox.aicentos.com/docs/plugins/overview/) |
| **主题** | 替换视觉系统，并提供主题专属页面。 | [主题开发](https://centfox.aicentos.com/docs/themes/overview/) |
| **SDK / RPC / CLI** | 从另一个应用或进程内嵌或驱动 Agent。 | [开发者入口](https://centfox.aicentos.com/docs/developers/overview/) |

### 从任意目录构建插件

不需要本仓库，也不需要 Centfox 的源码检出，就能写插件；Agent 同样不需要：

```bash
npx @centfox-org/plugin-cli init --id my-plugin --name "我的插件"
cd my-plugin && npm install
npx centfox-plugin-cli docs      # 手册在哪，对应哪个 SDK 版本
npm run install:centfox          # 构建、打包、装进正在运行的桌面端
npx centfox-plugin-cli watch     # 热重载：宿主直接从这个目录加载
```

`init` 会同时写一份 `AGENTS.md`，所以任何编码 Agent——Claude Code、Cursor 或 Centfox 自己——都能接手这个工程，无需宿主侧额外准备。插件手册随 `@centfox-org/plugin-sdk` 一起分发，Agent 读到的合同就是工程编译时用的那一份；`docs` 负责定位它，没人需要把 `node_modules` 路径写死。

要在同一个仓库里发布多个能力，就搭一个能力市场：

```bash
npx @centfox-org/plugin-cli init hub --name my-market \
  --repository https://github.com/me/my-market --min-app-version 0.55.0
```

这会生成索引骨架、`abilities/` 目录约定、仓库级 `AGENTS.md`，以及跑 `centfox-plugin-cli sync --check` 的 CI——它让 `.centfox/marketplace.json` 与每个能力包保持一致。日常命令总是作用于最近的能力目录，因此在市场仓库里开发和开发独立插件没有区别。

插件在 `plugin.json` 里声明自己的能力，特权操作由宿主授权、运行时再次校验。插件运行在桌面渲染进程内，应当被视为经过筛选的代码，而不是任意代码沙箱；分发之前请先读[插件的信任与权限模型](https://centfox.aicentos.com/docs/plugins/manifest-and-permissions/)。

## 数据与构建模式

Centfox 是本地优先的桌面客户端，不需要注册账户、没有订阅：填入 Aicentos API Key 即可使用平台模型，也可以连接其他 Provider 或本地推理服务。模型请求直达你配置的端点，凭据保存在本地凭据存储中。

本地优先不等于没有网络流量。模型 Provider、MCP 服务、插件、Webhook、IM 渠道和更新源各自形成自己的数据边界。请对照：

- [安全与数据边界](https://centfox.aicentos.com/docs/reference/security-and-data/)
- [配置路径](https://centfox.aicentos.com/docs/reference/configuration-paths/)
- [构建模式与环境变量](docs/desktop/build-modes.md)
- [安全策略](SECURITY.md)

## 仓库结构

本仓库是 Bun/TypeScript Monorepo，另外包含 Swift、Kotlin 与 Go 应用。依赖从应用指向可复用包，`packages/*` 不反向依赖 `apps/*`。

| 范围 | 职责 |
|---|---|
| [`apps/desktop`](apps/desktop) | Electron 桌面宿主与渲染层 |
| [`apps/cli-host`](apps/cli-host) | Coding Agent 的 CLI 宿主 |
| [`apps/docs-site`](apps/docs-site) | Next.js 文档站，发布在 `centfox.aicentos.com/docs` |
| [`apps/mobile/client-apple`](apps/mobile/client-apple) | Swift/SwiftUI 原生 iOS 客户端（经局域网或中继与桌面配对，端到端加密） |
| [`apps/mobile/client-android`](apps/mobile/client-android) | Kotlin Multiplatform Android 客户端（远程协议 v2，可查看并操作桌面） |
| [`apps/im-gateway`](apps/im-gateway) | Go 编写的 IM 旁路网关 |
| [`apps/remote-relay`](apps/remote-relay) | Cloudflare Worker / Durable Object 中继，只转发密文 |
| [`apps/ssh-helper`](apps/ssh-helper) | 远程项目用的远端 helper（Go 静态单文件，经 SSH stdio 通信） |
| [`apps/ssh-askpass`](apps/ssh-askpass) | Windows 的 SSH askpass 助手（Go 静态编译） |
| [`packages/ai`](packages/ai) · [`packages/agent`](packages/agent) | Provider 抽象与 Agent Loop |
| [`packages/coding-agent`](packages/coding-agent) · `packages/runtime-*` | 产品组合、运行时合同、工具、存储、MCP 与宿主适配 |
| [`packages/plugins`](packages/plugins) · [`packages/themes`](packages/themes) | 扩展 SDK、预置插件与主题 |

架构细节与公共集成合同见[开发者文档](https://centfox.aicentos.com/docs/developers/architecture/)与 [`docs/adr/`](docs/adr/)。

## 开发与贡献

统一使用 Bun 和仓库脚本；不要在这个 Monorepo 里运行裸 `bun test`。

```bash
bun run check:quick              # 改动文件的 lint 与架构守卫
bun run check                    # 完整 lint、类型和架构守卫
bun run test:pkg <package-name>  # 定向包测试
bun run test:changed             # 运行当前 diff 影响的测试
```

Pull Request 发往 **`centfox`** 分支（`main` 是干净的上游镜像）。贡献地图、测试要求与评审门槛见 [`CONTRIBUTING.zh-CN.md`](CONTRIBUTING.zh-CN.md)。架构与 Agent 协作规则见 [`AGENTS.md`](AGENTS.md)。

如需反馈，请[联系 Aicentos](mailto:aicentos.ai@gmail.com)。

## 文档

- [产品与使用指南](https://centfox.aicentos.com/docs/product/overview/)
- [插件开发](https://centfox.aicentos.com/docs/plugins/overview/)
- [主题开发](https://centfox.aicentos.com/docs/themes/overview/)
- [SDK、RPC、CLI 与架构](https://centfox.aicentos.com/docs/developers/overview/)
- [故障排查](https://centfox.aicentos.com/docs/troubleshooting/)
- [`QUICKSTART.zh-CN.md`](QUICKSTART.zh-CN.md)：仓库环境准备
- [`CONTRIBUTING.zh-CN.md`](CONTRIBUTING.zh-CN.md)：贡献流程
- [`docs/adr/`](docs/adr/)：架构决策记录

文档站同时提供 [`llms.txt`](https://centfox.aicentos.com/docs/llms.txt)、[`llms-full.txt`](https://centfox.aicentos.com/docs/llms-full.txt)，以及每页的 Markdown 版本，方便 Agent 消费。

## 致谢与许可

**特别致谢 [Open Astravia](https://github.com/maomaochong-ai/open-astravia) 与 [Open Vetta](https://github.com/openvetta/open-vetta)。** Centfox 基于 Open Astravia 二次开发，而 Astravia 源自 Open Vetta：桌面应用、智能体团队运行时、插件 SDK、主题系统与预设插件都来自这一脉络，在此之上完成了 Aicentos 品牌化与大量功能扩展。没有这两个项目打下的基础，就没有今天的 Centfox；其版权与 Apache-2.0 许可条款一并保留，完整署名见 [`NOTICE`](NOTICE)。

Centfox 同时也建立在更广泛的开源生态之上，包括 pi、Codex CLI、MCP、Electron、React、Bun、models.dev，以及 [`NOTICE`](NOTICE) 中列出的项目。完整第三方清单与原始版权声明以该文件为准。

Centfox 采用 [Apache-2.0](LICENSE) 许可（上游署名见 [`NOTICE`](NOTICE)），仓库已公开：[github.com/aicentos/centfox](https://github.com/aicentos/centfox)。

- **友情链接：** [LINUX DO](https://linux.do/) - 一个面向技术爱好者的中文社区。

