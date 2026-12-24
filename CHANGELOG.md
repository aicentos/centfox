# Centfox Changelog

Centfox 使用独立版本号，与上游 Open Astravia 的版本号不对应；每版在此记录对应的上游基线。

## [0.1.16] - 2026-12-24

- 跟进 open-vetta 0.6.64–0.6.66：会话流改版（中间步骤分阶段折叠、结论保留、流式淡入、远程断线修复）、插件回复前检查钩子（Plugin API 2.21.0）与模型配置报错提示、生图模型由 Agent 选择、SSH PTY 修复、Electron 升级 37.10.3（macOS 浮层/渲染崩溃自动重载修复）、移动端移除任务看板与执行过程分阶段；修复同步后 quality 红灯。

## [0.1.15] - 2026-12-23

- 跟进 open-vetta 0.6.63 与 open-astravia 0.6.54：蜂巢协作（协调者派生工蜂、蜂巢卡片/面板、技能取代预设协作，Agent Team/智能体档案退役）、新会话默认沙盒执行与一次性提权审批、延迟工具加载保前缀缓存、自定义图片服务多模型与模型列表拉取、设置页重排与冬季装饰件、会话历史增量查看器、设计画布路径统一；修复同步合并残留与打包/CI 红灯（锁文件、类型、技能漏移植、macOS runner）。

## [0.1.14] - 2026-12-21

- 跟进 open-vetta 0.6.62：toolResult 大图 IPC 前外置经 centfox-asset 按需加载、read 图片压缩阈值下调、subagent 状态增量折叠、通知标题仅读会话头部；修复异步闸门、action-RPC 绑定/IPv6/token、邀请二维码 relay URL 校验等。画布服务商目录 catalog.json 托管到官网 `/v1/catalog.json`。

## [0.1.13] - 2026-12-20

- 同步 open-vetta 0.6.60/0.6.61 与 open-astravia 0.6.53 差量：默认模型跟随会话、Agent 自动重试设置、iPad 布局与模型选择器分组收藏、文件图标主题预设、后台命令超时与宽泛 grep 拦截、文案跟随应用语言、侧栏切换加速与图片/视频结果卡片（品牌/云端/遥测跳过）；修复上游同步引入的 quality 红灯。

## [0.1.12] - 2026-12-18

- host-node 插件服务等托管 Node 运行时就绪后再启动，内置副本不可用时按需下载，修复影策服务报「Managed node runtime is not ready」；插件宿主协议补齐预览工具栏与 Popover 气泡导出。

## [0.1.11] - 2026-12-18

- 修复影策（open-ai-canvas）服务自启动：自动安装包内载荷（SHA-256 校验），兼容上游 ASTRAVIA_SERVICE_* 令牌与 astravia-plugin:// 旧协议，画布工具可注入普通会话。
- worktree 会话列表保留运行目录原始路径拼写；修复模型类型分类辅助函数类型错误。

## [0.1.10] - 2026-12-18

- 修复 service 型 MCP 插件（如影策 open-ai-canvas）工具未注入普通会话：宿主自动拉起已安装的受管服务，未就绪时注入引导说明。
- 模型拉取不再过滤非对话模型：图像/视频/音频/embedding 等全部保留并按类型分类展示，非对话不进对话选择器与默认模型。

## [0.1.9] - 2026-12-18

- 内容创作短剧工作台（BETA）：项目/剧本/分镜/SRT 字幕/逐镜提示词与 ffmpeg 合成脚本，衔接 video-gen 生成；侧栏画布入口内嵌 CentCanvas。
- 同步 open-vetta 0.6.59 与 open-astravia 0.6.52 差量：侧栏归档会话、手机插件视图、worktree 进仓库 .centfox/worktrees、缓存改进、Git 顶栏状态、品牌残留清洗。

## [0.1.8] - 2026-12-17

- 同步 open-vetta 0.6.56–0.6.58：会话 Git worktree 隔离（新建/PR 开始、AI 分支命名、应用回项目、冲突交 Agent）、删除快照恢复与应用撤销、worktree 自动清理与会话搬移、自动化前置检查、Goal 预加载缓存与舞台弹窗、渲染性能与远程/SSH 修复（品牌/云端/遥测跳过）。
- 自建 magpie-centfox 插件并同步独立仓 aicentos/magpie-centfox（CI/Release workflow 齐全，npm 待发布），恢复 Magpie 接入引导。

## [0.1.7] - 2026-12-17

- 首启引导走完整条链路（内嵌登录 Aicentos→推荐分组建 Key 一键导入→默认模型→首条消息），统一更新中心与侧栏角标，能力市场官方插件专区，预装插件工具栏统一毛玻璃浮动栏。
- 会话迁移：并行扫描 Claude Code/Codex/Gemini CLI/OpenCode/OpenClaw 历史会话勾选导入继续聊；自有会话单/批量导出导入包换机迁移。
- 同步 open-astravia 0.6.50–0.6.51：Codemode 转正默认优先、插件声明式配色主题与动作插件、视频生成独立内置插件、更新入口改版、UTF-16 原编码、远程/托盘/SSH askpass 修复（品牌/云端/遥测跳过）。
- 官网扫码连电脑、下载页平台识别与未签名提示前置、历史与版本页同源；修复通用技能同名误伤、文件树定位竞态、首启引导回退。

## [0.1.6] - 2026-12-16

- 同步 open-vetta P0/P1 可靠性修复：Anthropic 会话 user_id 固定中转账号、断流自动重试与状态恢复、thinking 拒绝调整重发、喊停未启动工具不执行、上下文圆环与输入法回车修复。
- 远程连接自动恢复（静默重连/唤醒切网/最近线路/顶替退让）、SSH 修复（Windows 密码/WSL/冷启动 helper/本机附件暂存）、冷启动与终端性能优化。
- 官网与文档站顶栏「下载客户端」按钮不再换行。

## [0.1.5] - 2026-12-15

- 统一文件预览体系：附件/Agent 产物/文件管理器/活动面板共用注册表分发（扩展名+MIME、打开方式与默认、缓存/分段取消读/缩略图/状态恢复、选区发送 Agent），新增官方预装 data-viewer（CSV/HTML/Mermaid 真渲染/压缩包/Notebook/EPUB）。
- 官方可选插件源 centfox-plugins：独立仓库按需安装，catalog jsDelivr/raw/GitHub API 三渠道、包下载多源容灾+SHA-256 校验、动态推荐「安装并打开」（任意格式查官方源与市场，无匹配诚实提示）、检查更新/更新角标/一键更新全部/历史回滚。
- 首个官方可选插件 model3d-viewer（GLB/GLTF/OBJ/STL/FBX/PLY，Three.js 按需加载、主题舞台/毛玻璃工具栏/截图发送 Agent），插件独立发版不随客户端。

## [0.1.4] - 2026-12-15

- 设计画廊风格库恢复并切自有仓库 aicentos/centfox-design-system-templates 的 centfox 分支（R2 镜像优先、上游兜底）；能力市场内置来源切自有仓库 aicentos/centfox-official-marketplace，存量配置自动迁移。
- 模型设置页优化：禁用模型置灰自动取消勾选并默认折叠、延迟分档着色带测试时间、按系列分组/只看已启用/按延迟排序、默认模型打标与不可用警告一键切换、预设服务商显示开关、批量结果与同步 diff 预览。
- Web 修复：一键配对链接在页面已打开时也能领取新邀请；打开大会话与文件预览放宽超时并自动重试，桌面扫描/加载去重缓存、转写转换 O(n)，文件错误按真实原因提示。
- 远程桌面严格 NAT 下经 TURN 中转兜底（relay 发短期凭据，Web 标注直连/中转；运维需一次性配置 Cloudflare Calls TURN secrets）。

## [0.1.3] - 2026-12-15

- Centfox Web 版上线：app.centfox.aicentos.com 浏览器操控桌面（连接码/一键授权链接配对、会话/提问/模型切换、文件只读预览、PWA 安装、本地通知、WebRTC 远程桌面、附件发送、多标签防顶替、断线排队）。
- 域名收敛：app/dl/relay.centfox.aicentos.com 双绑，旧域名保留兼容；四端默认中继切 relay.centfox.aicentos.com，存量配对不变（此前 relay 配过手机的请桌面与移动端同批升级）。
- 内嵌 Aicentos 改进：页面保活+空闲预加载、导入按钮去重且不可用/分组已删 Key 不注入、预置占位折叠、品牌狐狸图标、侧边栏入口默认展示、服务商配置导入导出、错误提示人话化。
- 修复 Claude 自适应思考模型关闭思考时报错（改发 adaptive+low，参数错误不再当限流重试）；已配对设备区分手机/浏览器并显示可读名称；relay 探活降频降额度消耗。
- 文档站 /docs 真正上线（中文 /docs、英文 /docs/en、真 404、llms.txt），图片/内链补前缀、深浅色适配；官网 header/footer 产品导航、OG 分享图换 PNG、首页区块拆分。

## [0.1.2] - 2026-12-15

- 内嵌 Aicentos 中转站：侧边栏入口在应用内打开 aicentos.com，API Keys 页一键导入 Key（可选择端点协议，新增配置不覆盖已有）。
- 服务商模型批量工具：批量真实测试模型、一键启用可用模型、同步渠道模型（保留启停选择）。
- 官网 dark/light 主题适配补齐，主题图标随切换变化，演示面板跟随主题；统一桌面端和移动端默认狐狸图标。

## [0.1.1] - 2026-12-14

- 桌宠、光标、像素图标换成小狐狸；官网与文档站改版（SEO/AI 发现、任务分组指南）。
- 插件市场口径明确为社区市场；关于页可直达文档/下载/反馈。

## [0.1.0] - 2026-12-14

- 首个 Centfox 版本，基于 Open Astravia **0.6.49**（上游基线 commit `9949625`）。
- 全量改名 Centfox（包名 `@centfox/*`、appId `com.aicentos.centfox`、数据目录 `~/.centfox`）。
- 内置 Aicentos 双协议预置：Claude 格式（`https://aicentos.com`）与 OpenAI 格式（`https://aicentos.com/v1`），导入 key 即可拉取模型。
- 遥测默认关闭，Cloud 账号系统默认禁用（lite 形态）。
