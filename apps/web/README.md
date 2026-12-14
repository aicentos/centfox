# Centfox Web — 远程控制客户端

在浏览器里操控自己电脑上运行的桌面 Centfox：看会话、发消息、回答 Agent
提问、切换模型、中断运行。文件与工具仍在桌面端执行，浏览器只是遥控器。

部署在独立子域 `app.centfox.aicentos.com`（旧 `app.aicentos.com` 兼容期双绑）（Cloudflare Pages 项目 `centfox-web`），
经自有中继 `relay.centfox.aicentos.com`（旧 `relay.aicentos.com` 双绑保留，存量配对继续可用） 与桌面端通信，协议为
`@centfox/remote-control` v2（端到端加密，relay 只转发密文）。

## 形态与边界

- Web 客户端以协议的 `mobile` 角色接入，相当于「又一台手机」：必须走
  自己的一次配对（连接码+密码，或粘贴配对链接），不能复用手机凭据。
- relay-only：LAN 直连在 HTTPS 页面是 mixed content，浏览器直接拦。
- 没有工具权限审批（协议里不存在这个概念），最接近的是 Agent 提问应答。
- 已有：文件浏览/只读预览、附件发送（粘贴/拖拽/选择图片与文件）、
  WebRTC 远程桌面（只看+输入，ICE 只有 STUN 无 TURN）、PWA、
  本地通知（页面开着时；非 Web Push，关页收不到）。
- 未做：多桌面切换。

## 安全

配对凭据（identity 私钥 + mobileSecret）是长期凭据，存在浏览器里：
勾选「记住」进 localStorage，不勾选进 sessionStorage（关页即弃）。
XSS 即等于冒充这台设备，直到桌面端解除配对，所以：

- 独立 origin，不与官网共享 localStorage；
- 严格 CSP（`public/_headers` + 构建注入的 meta），`connect-src` 只放
  自有 relay，零第三方脚本；
- 凭据永不进 URL 与日志（secret 走 WebSocket subprotocol）。

改动 CSP 或引入第三方资源前先想清楚这条边界。

## 开发

```bash
bun install            # 仓库根目录
bun run --cwd apps/web dev        # http://localhost:5174
bun run --cwd apps/web test
bun run --cwd apps/web typecheck
bun run --cwd apps/web build
```

协议包、远程桌面包与 markdown 走源码别名（`vite.config.ts` / `tsconfig.json` paths），
不需要先构建 `packages/remote-control/dist` / `packages/remote-desktop/dist`。本地联调需要桌面 Centfox
开启云端访问并生成连接码；relay 的 CORS 已放行 `http://localhost:*`。

## 部署

`.github/workflows/deploy-web.yml`：push `centfox` 分支且
`apps/web/**`（或协议/markdown 包）变更时构建并部署 Pages，绑定
`app.centfox.aicentos.com` 与旧 `app.aicentos.com`。凭据用仓库 Secrets `CLOUDFLARE_API_TOKEN` /
`CLOUDFLARE_ACCOUNT_ID`。
