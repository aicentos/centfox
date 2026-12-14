# Centfox 官网

官网源码。产品与下载信息以仓库根 [README.zh-CN.md](../README.zh-CN.md) 为准。

## 技术栈

- **Vite 7 + React 19 + TypeScript**：四个页面共用组件和 HTML 模板
- 客户端路由（History API）：每条路由提供独立 HTML 摘要，React 接管 `/`、`/features`、`/download`、`/about`
- 样式集中在 `src/style.css`，用 CSS 变量做主题与尺度；没有 CSS 框架
- 构建产物输出到 `website/dist`（仓库根 `.gitignore` 已忽略 `dist/`，不入库）

## 路由

| 路径 | 页面 | 内容 |
| --- | --- | --- |
| `/` | `pages/home.tsx` | 首屏可切换订单分析、会议纪要和代码修改示例、隐私承诺、真实任务走查（竖向时间线 + 应用窗口）、技能与插件生态、知识库、FAQ、收尾（自我介绍 + 五张角色拼贴） |
| `/features` | `pages/features.tsx` | Work / Coding 两档切换（默认 Work）：工作场景 tab + 邮件 mock；Work 下有丰富回答/批量队列/能力广场；Coding 下有内置 Git/插件生态 + SDK；两档共用并行工作流、主动澄清、工具箱 |
| `/download` | `pages/download.tsx` | 按设备推荐安装包、其他版本、手机端与安装说明 |
| `/about` | `pages/about.tsx` | 「大家好，我叫小狐狸」开场 + 工作区、扩展、数据范围和项目来源 + 收尾 CTA |
| 文档 | 外链 | `https://centfox.aicentos.com/docs` |

路由和双语元数据集中在 `src/app/pages.ts`。新增路由时在 `discovery.ts` 补上对应指南和摘要。
官网提供 `/robots.txt`、`/sitemap.xml`、`/llms.txt`、`/llms-full.txt` 和四页的双语 Markdown（首页用 `/index.md`，其余路径加 `.md`）。
官网全文入口汇集四页产品说明。使用手册由 `/docs/llms.txt` 和 `/docs/llms-full.txt` 单独提供。

## 常用命令

```bash
bun install        # 安装依赖
bun run dev        # 本地开发（http://localhost:5173）
bun run build      # 生产构建 → dist/
bun run preview    # 本地预览构建产物（http://localhost:4173）
bun run typecheck  # tsc --noEmit
bun run test       # 组件渲染契约 + 资源守卫
```

## 目录结构

```text
website/
├── index.html          # 唯一入口：主题预设 + <div id="root">
├── vite.config.ts      # React 插件、每页 HTML 与机器可读资源输出
├── public/             # 原样复制的静态资源（截图、插件图标、字体）
├── src/
│   ├── main.tsx        # 挂载 + 按路由选页面
│   ├── app/
│   │   ├── router.ts   # 站内导航、路由订阅与页面元数据更新
│   │   ├── theme.ts    # 深浅主题（localStorage + 系统偏好）
│   │   ├── ui.tsx      # Link / ExternalLink / 图标集 / 滚动显现
│   │   └── layout.tsx  # 页头（主导航和下载入口）、页脚（链接）
│   ├── pages/          # home / features / download / about；首页生态/FAQ/收尾区块已拆为 home-ecosystem.tsx + home-ecosystem.css、home-faq.tsx + home-faq.css、home-closing.tsx + home-closing.css（数据/组件/专属样式同处）
│   ├── lib/            # 下载平台解析、手机端链接（纯函数，便于单测）
│   └── style.css       # 设计令牌与全部样式
└── test/               # 渲染契约、路由、资源守卫
```

新增页面：在 `pages/` 加组件 → 在 `app/pages.ts` 的 `ROUTES` / `ROUTE_META` 登记 → 在 `main.tsx` 加分支 →
在 `discovery.ts` 补上页面摘要与相关文档。

## 设计参考

- 首页以雪景和可切换的桌面工作区为主视觉，橙色用于狐狸标识与选中态。
- 工作区由 `pages/work-preview.tsx` 渲染，桌面展示三栏，手机改为横排任务按钮和纵向内容。
- 字体：标题 Hanken Grotesk（变量字重 300–800），代码与数字 IBM Plex Mono，两者都随包提供
- 动效克制：滚动显现 14px 位移；分段切换只做 0.16s 淡入；首屏服务商条是 30s 循环跑马灯；`prefers-reduced-motion` 下全部关闭
- 主题切换不做颜色过渡（半透明表面逐层插值会闪白）
- **主题是站点级 store**：`app/theme.ts` 用 `useSyncExternalStore`，所有 `useTheme()` 共享同一份状态；切主题会同步 `data-theme`、`<meta name=theme-color>`、localStorage 与依赖主题的图片（走查里的产品截图）。新增主题相关图片时不要再各自 `useState`
## 内容维护

- **文案**：改对应页面里的数据常量（如 `pages/home.tsx` 的 `JOURNEY` / `PROMISES`、`pages/home-ecosystem.tsx` 的 `SKILL_NODES`、`pages/home-faq.tsx` 的 `FAQ`），不要散落在 JSX 里
- **角色素材**：`public/mascot/` 中使用原创小狐狸插画，替换时保持文件名不变。
  源图与脚本不落户仓库；新增或删除图片必须同步更新引用，`test/no-zombie-assets.test.ts` 会拦住没人用的图
- **分段切换**：页面内用 `useState` 控制，只切内容不换路由；新增分段要同时更新可访问属性（`role="tab"` / `aria-selected`）
- **品牌叙事（重要）**：Centfox 定位为 Aicentos 的桌面 AI Agent 客户端，官网引导用户阅读文档，不链接私有仓库；上游署名只在 about 页保留一处「基于 Open Astravia」链接，其余页面不出现上游仓库链接。这条由 `test/site-sections.test.ts` 的品牌口径用例守着
- **品牌图标**：导航、页脚与站点图标使用 Centfox 品牌资源。
- **收尾拼贴**：五种桌宠动作沿雪坡排列，小屏改为横排。
- **升级版本号**（发版后）：由 `desktop-release` 自动跑 `scripts/release/bump-website-version.mjs`，改齐 4 个文件
  （`src/pages/download.tsx` 的 `DOWNLOAD_VERSION` 与产物链接、`package.json` 的 `version`、
  `test/download-target.test.ts` 的 `VERSION`）。只有手工补发时才需要自己跑（`--check` 可校对）
- **下载链接**：指向 R2 直链 `https://dl.centfox.aicentos.com/app/（旧 dl.aicentos.com 双绑保留）<带版本号的产物名>`，必须在产物上传完成后再改版本号，
  否则链接 404。顺序见 [docs/release/desktop-release-runbook.md](../docs/release/desktop-release-runbook.md) 的「顺序不能换」

## 部署

静态产物目录为 `website/dist`，托管方应优先解析对应目录的 `index.html`，并将 `/docs` 和其子路径转发给文档站。
自动化在 [.github/workflows/deploy-website.yml](../.github/workflows/deploy-website.yml)，一次构建投递到两个目标；
启用 R2 镜像的四步清单、缓存档位与排错表在 [docs/deploy/website.md](../docs/deploy/website.md)：

- **Cloudflare Pages**（当前对外域名）：构建命令 `cd website && bun install && bun run build`，输出目录 `website/dist`；
  不要将所有请求重写为根目录的首页，否则各页的摘要、规范链接和结构化数据会丢失。
- **R2 镜像**（桶名默认为下载桶）：把构建产物 `rclone copy` 到桶根目录。桶名按 `r2_bucket` 输入 →
  仓库变量 `CENTFOX_WEBSITE_R2_BUCKET` → secret `CENTFOX_R2_BUCKET` 依次取值，都没有时这一步整体跳过。
  `assets/**` 缓存一年且不可变，`*.html` 不缓存，其余资源一小时；上一版遗留的哈希资源按清单差集删除。
  凭据优先用官网镜像专用的 `CENTFOX_WEBSITE_R2_ACCESS_KEY_ID` / `CENTFOX_WEBSITE_R2_SECRET_ACCESS_KEY`；
  没配时回落到下载桶的 `CENTFOX_R2_*`（账号 ID 复用 `CENTFOX_R2_ACCOUNT_ID`）。本仓库拿到的这套令牌是
  **单桶授权**的（`rclone lsd r2:` 会 403），所以回落到它时只能写它自己那个桶——想把镜像放到别的桶，
  必须给那个桶单独发一套令牌并填上 `CENTFOX_WEBSITE_R2_*`。
  下载桶根目录同时存着安装包与插件，所以清理只在站点独占的目录（根目录文件、`assets/`、`community/`、
  `download/`、`fonts/`、`mascot/`、`scene/`）里算差集，`app/`、`client-mobile/`、`plugins/` 永不进候选；
  差集里万一流进这三个前缀会直接中止。上传不过滤前缀（`app/app-dark.webp`、`plugins/*.png` 是页面插图）。
  桶没绑自定义域名就访问不到；纯 R2 自定义域名既不解析目录索引（`/` 回 404），也不做 SPA 回落，
  所以它是镜像而不是对外域名。

## 质量

- `bun run test`：组件渲染后的结构契约、路由表、下载链接一致性、资源与类名守卫
- `bun run typecheck`：本地类型检查
- 仓库根 `bun run check`
