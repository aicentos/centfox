# 搜索提交清单（Google Search Console / Bing Webmaster Tools）

`centfox.aicentos.com` 官网与 `/docs` 文档站的搜索引擎提交、验证与收录检查清单。
提交动作都在 Google / Bing / Cloudflare 后台手工完成，仓库侧只提供 sitemap、
robots.txt、llms.txt 与 IndexNow key 文件；本文按「照着做」的顺序写。

前置事实（改动前先核对，别凭记忆）：

- 官网 sitemap、robots.txt、llms.txt 由 `website/discovery.ts` 的 `resources()`
  构建期生成，不是 `website/public/` 里的静态文件。
- 文档站 sitemap 由 `apps/docs-site/app/sitemap.ts` 生成，部署在 `/docs` 前缀下。
- 中英同 URL、靠 `?lang=zh` / `?lang=en` 区分，canonical 指向无参 URL，
  hreflang 在页面 `<head>` 与 sitemap 里双写（官网与文档站同口径）。
- `aicentos.com` 根域是 New API 平台，与 Centfox 官网是两个产品；下面涉及
  根域的步骤都要意识到数据会混在一起。

## 0. 提交前自检（5 分钟）

先确认要提交的东西在线上真的可达，再去后台点按钮：

```bash
curl -sI https://centfox.aicentos.com/sitemap.xml | head -1
curl -sI https://centfox.aicentos.com/docs/sitemap.xml | head -1
curl -s  https://centfox.aicentos.com/robots.txt
curl -sI https://centfox.aicentos.com/llms.txt | head -1
curl -sI https://centfox.aicentos.com/docs/llms.txt | head -1
```

期望：两个 sitemap 与两个 llms.txt 都是 `200`；robots.txt 内容为
`Allow: /`、`Disallow: /docs/api/`，并带两行 `Sitemap:`（见第 2 节）。
任何一个不是 200，先修部署，不要提交——提交一个 404 的 sitemap 只会在
后台留一条错误记录，还要等它自己重试。

## 1. 站点验证

### 1.1 先决定 property 类型（Google）

| 类型 | 填什么 | 覆盖范围 | 验证方式 |
| --- | --- | --- | --- |
| Domain property | `aicentos.com` | 根域 + 全部子域（centfox、dl、app…）、http/https 全部协议 | 只能 DNS TXT |
| URL-prefix property | `https://centfox.aicentos.com/` | 仅该协议 + 该主机 + 该路径前缀 | HTML 文件 / meta 标签 / DNS 等多种 |

推荐组合：**两个都建**。

- Domain property `aicentos.com`：一次 DNS 验证覆盖所有子域，以后新增子域
  不用再验证；也能看到 dl、app 等子域有没有被误收录。
- URL-prefix `https://centfox.aicentos.com/`：日常看数据用这个。Domain
  property 的报表会把根域 New API 平台的流量和 Centfox 官网混在一起，
  关键词、点击、收录数都无法直接解读；URL-prefix 才是 Centfox 自己的数。
  Sitemap 提交、URL 检查、请求编入索引也都在这个 property 里做。

注意：Domain property 权限等于整个根域的搜索数据权限，给协作者授权时
优先给 URL-prefix，不要随手给 Domain。

### 1.2 推荐：DNS TXT 验证（Cloudflare）

适用于 Domain property（`aicentos.com`），Bing 手动验证时也可用同一套路。

1. Google Search Console → 添加资源 → 左侧「网域」填 `aicentos.com` →
   复制它给的 TXT 值（形如 `google-site-verification=<一串字符>`）。
2. Cloudflare Dashboard → `aicentos.com` 区域 → DNS → Records → Add record：
   - Type：`TXT`
   - Name：`@`（代表根域 `aicentos.com` 本身）
   - Content：粘贴第 1 步的完整字符串，不要加引号，Cloudflare 会自己处理
   - TTL：`Auto`
   - TXT 记录没有代理开关（橙云只对 A/AAAA/CNAME 有效），不用管。
3. 保存后等几分钟，本地确认解析生效：

   ```bash
   dig +short TXT aicentos.com
   # 输出里应能看到 "google-site-verification=..." 这一条
   ```

4. 回 Search Console 点「验证」。失败先等 10–30 分钟再点，不要反复改记录。

注意事项：

- **验证通过后不要删这条 TXT**。Google 会定期复查，删了 property 会掉验证。
- 根域可以同时有多条 TXT（SPF、其他服务验证等），互不影响，不要覆盖已有的。
- 如果只想验证子域（例如给 Bing 单独验证 `centfox.aicentos.com`），
  Name 填 `centfox` 而不是 `@`，其余相同。填错 Name 是最常见的失败原因：
  `@` 的记录验证不了子域 property，`centfox` 的记录也验证不了根域 property。
- DNS 编辑需要区域 DNS 权限；CI 用的 token 通常没有，需账号管理员手动加
  （与 [dl-noindex.md](./dl-noindex.md) 里 Transform Rule 是同一类限制）。

### 1.3 备选：HTML 文件验证

适用于 URL-prefix property（Google）与 Bing 手动验证。

1. 后台下载验证文件：Google 是 `google<哈希>.html`，Bing 是 `BingSiteAuth.xml`。
2. 放进 `website/public/`（原样提交进仓库，不要改文件名、不要改内容）。
3. 部署官网（走既有 deploy-website 流水线，见 [website.md](./website.md)）。
4. 验证文件真的以原文可达，而不是被 SPA 回落成首页：

   ```bash
   curl -s https://centfox.aicentos.com/google<哈希>.html
   # 期望输出就是文件原文（一行 google-site-verification: ...），
   # 如果输出的是首页 HTML，说明回落规则吞了它，先修再点验证
   ```

5. 回后台点验证。文件**永久保留**在 `website/public/`，删掉同样会掉验证；
   它会被 R2 镜像一并同步，不用单独处理。

### 1.4 备选：HTML meta 标签验证

1. 后台给一行标签：Google 是
   `<meta name="google-site-verification" content="...">`，
   Bing 是 `<meta name="msvalidate.01" content="...">`。
2. 加到 `website/index.html` 的 `<head>` 里（官网各路由共用这份模板，
   `website/discovery.ts` 只替换 `<!-- page-meta -->` 占位，不会动它）。
3. 部署后确认：

   ```bash
   curl -s https://centfox.aicentos.com/ | grep -i "site-verification\|msvalidate"
   ```

4. 回后台点验证。标签同样永久保留；以后改 `index.html` 时别顺手删掉。

三种方式选一即可，DNS TXT 最省事（不依赖部署、不进仓库）。如果已经用
DNS 验证了 Domain property，URL-prefix property 通常会自动继承验证，
不用再走 1.3 / 1.4。

### 1.5 Bing Webmaster Tools

两条路，优先第一条：

- **从 Google Search Console 导入**（推荐）：Bing Webmaster Tools 登录后选
  「Import from Google Search Console」，授权后勾选
  `https://centfox.aicentos.com/`，站点与 sitemap 会一起带过来，免二次验证。
  前提是 1.1 的 URL-prefix property 已验证通过。
- **手动添加**：Add a site 填 `https://centfox.aicentos.com/`，验证方式三选一：
  `BingSiteAuth.xml` 文件（1.3）、`msvalidate.01` meta 标签（1.4）、
  或 DNS 记录（1.2，Name 填 `centfox`）。

## 2. Sitemap 提交

要提交的就两个 URL，官网与文档站各一个：

| Sitemap | 内容 | 生成方 |
| --- | --- | --- |
| `https://centfox.aicentos.com/sitemap.xml` | 官网 4 个路由（`/`、`/features`、`/download`、`/about`），带 hreflang | `website/discovery.ts` |
| `https://centfox.aicentos.com/docs/sitemap.xml` | 文档站全部页面（含指南页），带 hreflang | `apps/docs-site/app/sitemap.ts` |

robots.txt 在 `https://centfox.aicentos.com/robots.txt`（根路径，构建生成），
内容已声明两个 sitemap：

```
User-agent: *
Allow: /
Disallow: /docs/api/

Sitemap: https://centfox.aicentos.com/sitemap.xml
Sitemap: https://centfox.aicentos.com/docs/sitemap.xml
```

爬虫只认主机根路径的 robots.txt；`/docs/robots.txt` 即使存在也不会被当作
规则读，所以文档站的抓取规则只能写在根 robots.txt 里（现在只有
`Disallow: /docs/api/` 一条，别在别处重复维护）。

提交步骤：

- **Google**：Search Console → 选中 URL-prefix property → 左侧「Sitemap」→
  依次输入 `sitemap.xml`、`docs/sitemap.xml`（该输入框填相对路径）→ 提交。
  状态应变为「成功」，并显示已发现的 URL 数；显示「无法抓取」先回第 0 节自检。
- **Bing**：Webmaster Tools → Sitemaps → Submit sitemap → 填完整 URL，
  两个各提交一次（从 GSC 导入时已带过来的话，确认列表里有即可，不用重交）。

之后每次新增页面（新路由、新文档、新指南），只要 sitemap 生成逻辑覆盖到了，
不用重新提交，搜索引擎会按自己的节奏重读；但新页面想快点被发现，
走第 3 节的「请求编入索引」或第 4 节 IndexNow，不要靠反复重交 sitemap。

## 3. 收录检查

### 3.1 site: 查询（最快的一眼）

在 Google / Bing 搜索框直接查：

```
site:centfox.aicentos.com
site:centfox.aicentos.com/docs
site:centfox.aicentos.com/docs/guides
site:centfox.aicentos.com "Centfox"
```

看三件事：收录总数是否在涨、标题/摘要是不是页面真实的 title/description
（出现旧文案说明索引还没更新）、有没有不该出现的 URL（`dl.` 子域、
`?lang=` 变体单独成条、`/docs/api/` 等）。`site:` 的数字是估算值，
只看趋势和异常，不当精确收录数。

### 3.2 GSC URL 检查（单页确诊）

Search Console 顶部搜索框粘贴完整 URL → 看「网址是否已编入索引」：

- 已收录：确认 Google 选定的 canonical 是无参 URL（见 3.4）。
- 未收录：点「测试实际网址」先排除抓取/渲染问题（状态码、robots、noindex），
  没问题再点「请求编入索引」。该按钮有每日配额，只给重要新页面用
  （首页、下载页、新指南），不要拿它批量刷文档页。
- Bing 对应功能在 Webmaster Tools → URL Inspection，另有 URL Submission
  可手动提交（有每日配额），用法相同。

优先手动请求编入索引的页面：`/`、`/download`、`/features`、`/about`、
`/docs/`，以及 3.5 的指南页。

### 3.3 覆盖率报告看什么

Search Console →「网页索引编制」→「网页」（旧称覆盖率报告）。按原因分类，
逐类判断是预期还是故障：

| 原因 | 判断 |
| --- | --- |
| 已编入索引 | 正常，看数量趋势 |
| 备用网页（有适当的规范标记）Alternate page with proper canonical | **预期**：`?lang=zh` / `?lang=en` 变体 canonical 到无参 URL，本来就该归到这一类，数量约等于已收录页数 × 2 属正常 |
| 已发现 – 尚未编入索引 Discovered – currently not indexed | 新站常见，说明知道 URL 但还没排上抓取；长期不消退查内链（页面有没有被站内链接指向）与 sitemap 是否包含 |
| 已抓取 – 尚未编入索引 Crawled – currently not indexed | 抓了但判定不值得收：多为内容薄、与已有页重复；指南页落到这里要改内容，不是等 |
| 重复网页，用户未选定规范网页 Duplicate without user-selected canonical | **故障**：canonical 没写或写错，查 3.4 |
| 被 robots.txt 屏蔽 | 只应出现在 `/docs/api/`；其他路径出现说明 robots 写错了 |
| 含 noindex 标记而被排除 | 官网与文档页不应出现；出现先查页面 meta 与响应头（dl 子域的 noindex 规则别误伤主站，见 [dl-noindex.md](./dl-noindex.md)） |
| 软 404 / 找不到 (404) | sitemap 里有已下线 URL，或 SPA 回落把不存在的路径回了 200 首页 |
| 网页会自动重定向 Page with redirect | 预期内的跳转（http→https、尾斜杠）不用管；站内链接直接指向跳转源则改链接 |

### 3.4 hreflang / canonical 排查

本站口径：canonical 永远是无参 URL；`zh-CN` → `?lang=zh`、`en` → `?lang=en`、
`x-default` → 无参 URL，`<head>` 与 sitemap 双写且必须互指（reciprocal）。
排查命令：

```bash
curl -s https://centfox.aicentos.com/download | grep -E "canonical|hreflang"
curl -s "https://centfox.aicentos.com/download?lang=en" | grep -E "canonical|hreflang"
curl -s https://centfox.aicentos.com/docs/sitemap.xml | grep -A2 guides | head -20
```

逐项核对：

- 两个语言变体的 canonical 都是 `https://centfox.aicentos.com/download`
  （无参），不是各自带参、更不是指向对方语言。
- hreflang 三行齐全且 href 是绝对 URL；sitemap 里同一 URL 的
  `xhtml:link` 与 head 里一致。
- 文档页 canonical 带尾斜杠（`/docs/<slug>/`），sitemap、内链、hreflang
  三处写法一致，不要一处带斜杠一处不带——那会被当成两个 URL 竞争。
- 在 GSC URL 检查里看「Google 选定的规范网址」与「用户声明的规范网址」
  是否一致；不一致说明 Google 不信任我们的 canonical，常见原因是
  变体之间内容差异太小或内链都指向带参 URL。

### 3.5 长尾指南页清单

`/docs/guides/` 下三篇指南，中英各一版，共 6 个 URL，是长尾搜索的主力，
上线后逐个做 3.2 的请求编入索引 + 第 4 节 IndexNow ping。

三篇指南（源文件在 `apps/docs-site/content/docs/guides/`，英文版在
`content/docs/en/guides/`）：

| 指南 | 中文（canonical） | 英文变体 |
| --- | --- | --- |
| 一把 Key 跑遍所有大模型：Aicentos 接入 Centfox 教程 | `https://centfox.aicentos.com/docs/guides/aicentos-one-key/` | 同 URL 加 `?lang=en` |
| Centfox vs Cursor / Claude Code：桌面 Agent 怎么选 | `https://centfox.aicentos.com/docs/guides/centfox-vs-cursor-claude-code/` | 同 URL 加 `?lang=en` |
| 浏览器远程操控桌面 Agent：Centfox Web 使用指南 | `https://centfox.aicentos.com/docs/guides/centfox-web-remote-control/` | 同 URL 加 `?lang=en` |

另有指南索引页 `https://centfox.aicentos.com/docs/guides/`，一并检查。
合计待检查：3 篇 ×（无参 canonical + `?lang=en` 英文变体）+ 索引页。
英文版是否已上线以 sitemap 实际内容为准，提交前先拉真实清单核对：

```bash
curl -s https://centfox.aicentos.com/docs/sitemap.xml \
  | grep -o "https://centfox.aicentos.com/docs/guides/[^<]*" | sort -u
```

若 grep 无输出，说明指南页还没进 sitemap——先查 `apps/docs-site` 的
sitemap 生成是否覆盖 guides 目录，不要去后台硬提交不存在的 URL。
检查标准：无参版已收录、英文变体归入「备用网页（有适当的规范标记）」
或被 hreflang 正确关联、标题含目标长尾词。

## 4. IndexNow

IndexNow 是把「URL 有更新」主动推给搜索引擎的协议，一次提交，
参与方共享：**Bing、Yandex** 是主要支持方（另有 Seznam、Naver 等），
**Google 不支持**——Google 侧只能靠 sitemap + 请求编入索引，别指望 ping 它。

### 4.1 Key 文件

- 位置：`website/public/<key>.txt`，文件名即 key，文件内容也只有 key 本身
  （一行，无多余空白）。
- 当前 key 文件是 `website/public/d462dbff87ee9a535026c26a0004dd8a.txt`
  （key 即文件名去掉 `.txt`）；**以仓库里实际存在的文件为准**，
  若以后轮换，同步改本文这一行。确认方式：

  ```bash
  ls website/public/*.txt
  curl -s https://centfox.aicentos.com/d462dbff87ee9a535026c26a0004dd8a.txt
  # 期望原样输出 key 本身
  ```

- 部署后 key 文件在站点根路径可达，搜索引擎靠它验证提交者对该主机的所有权。
- 不要改名、不要随手重新生成 key：换 key 等于旧 key 立即失效，
  已提交记录的验证链会断；真要轮换，新旧文件并存过渡后再删旧的。
- key 不是秘密（本来就公开在站点根目录），可以进仓库；但也别拿它当
  任何其他系统的凭据复用。

### 4.2 Ping 脚本

脚本：`scripts/ops/indexnow-ping.mjs`。首次使用先看它自己的用法说明，
不要凭本文猜参数：

```bash
node scripts/ops/indexnow-ping.mjs --help
```

典型用法（参数名以 `--help` 输出为准）：

```bash
# 提交单个/多个更新过的 URL
node scripts/ops/indexnow-ping.mjs \
  https://centfox.aicentos.com/docs/guides/aicentos-one-key/ \
  https://centfox.aicentos.com/download
```

使用纪律：

- 只 ping **新增或内容实质更新**的 URL（新指南上线、下载页改版、文档大改），
  不要每天把全站 URL 重刷一遍——IndexNow 明确要求只提交变更，滥用会被限流。
- 部署完成、线上确认 200 之后再 ping；ping 一个还没上线/已 404 的 URL
  只会让搜索引擎来抓个空。
- 返回码判读：`200` / `202` 为已接受（202 表示 key 验证待完成，属正常）；
  `403` 多为 key 文件不可达或内容与文件名不一致；`422` 多为 URL 不属于
  key 所在主机或格式错误；`429` 为提交过频，停下来等，不要重试轰炸。
- ping 只是「通知来抓」，不保证收录，更不保证排名；收录结果仍回第 3 节查。

## 5. 提交后节奏

### 每周（约 15 分钟）

- [ ] GSC「效果」：总点击、总曝光、平均 CTR、平均排名的周环比；
      「查询」里有没有新出现的长尾词（有就考虑补指南页或改标题）。
- [ ] GSC「网页索引编制」：已收录数变化；新增的未收录原因分类，
      按 3.3 表格判断预期/故障，故障类当周处理。
- [ ] GSC「Sitemap」：两个 sitemap 状态仍为成功、已发现 URL 数与
      实际页面数对得上。
- [ ] Bing Webmaster Tools：Search Performance 趋势与 GSC 是否大体一致；
      URL Inspection 抽查一个新页面；有抓取错误（Crawl Errors）先看 5xx。
- [ ] `site:centfox.aicentos.com` 抽查：有没有异常 URL 混入
      （dl 子域、带参变体单独收录、旧标题残留）。

### 每月

- [ ] GSC 体验类报告：Core Web Vitals、HTTPS 是否有新增不合格 URL。
- [ ] 安全与手动措施：确认无手动处罚、安全问题（正常应一直为空，
      出现即最高优先级）。
- [ ] 关键词复盘：指南页各自的目标长尾词排名与曝光，长期无曝光的
      改标题/内容或合并，不要只加新页不修旧页。
- [ ] 外链（GSC「链接」）：有没有新的引用站点；异常垃圾外链不用处理，
      Google 默认忽略，不要乱用 disavow。

### GEO 检查（AI 搜索可见性）

传统收录之外，AI 搜索（ChatGPT Search、Perplexity、Bing Copilot 等）
引用的是可抓取的结构化内容，单独检查：

- [ ] llms.txt 可达且内容新鲜：
      `curl -s https://centfox.aicentos.com/llms.txt` 与
      `https://centfox.aicentos.com/docs/llms.txt` 均 200，
      且列出的页面与当前站点结构一致（新指南上线后应出现在里面，
      没出现说明生成逻辑没覆盖，回 `website/discovery.ts` / 文档站查）。
- [ ] llms-full.txt 同样可达（官网与 `/docs` 各一份）。
- [ ] 手工在 2–3 个 AI 搜索里问品牌词与场景词（如「Centfox 是什么」、
      「桌面 AI Agent 客户端推荐」类问题），记录是否被引用、引用的是
      哪个 URL、描述是否准确；结果记进当月复盘，不追求单次排名。
- [ ] 页面结构化数据还在：`curl -s https://centfox.aicentos.com/ | grep ld+json`
      有输出；大改版后用 Google 富媒体搜索结果测试抽查首页。
- [ ] Bing 收录是多数 AI 搜索的底座之一：Bing 侧收录数掉队时，
      先按第 3、4 节补 Bing，不要只盯 Google。

### 变更触发（不等周节奏）

- 新指南/新文档上线：请求编入索引（3.2）+ IndexNow ping（4.2）+ 确认进 sitemap 与 llms.txt。
- 页面下线/改 slug：旧 URL 做 301 到新 URL，更新 sitemap 与内链，
  观察覆盖率报告里旧 URL 是否转为「网页会自动重定向」。
- 域名或部署目标变更：重跑第 0 节自检，并确认验证 TXT / 验证文件 /
  IndexNow key 文件在新目标上仍可达。
