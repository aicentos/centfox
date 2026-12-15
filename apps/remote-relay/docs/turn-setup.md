# TURN 中转兜底配置（Cloudflare Calls TURN）

远程桌面画面走 WebRTC：能打洞就直连，严格 NAT（对称 NAT、运营商
CGNAT、企业防火墙）打洞必然失败，此时需要 TURN 服务器中转画面。
relay Worker 的 `GET /v2/turn-credentials` 负责发放 1 小时短期凭据；
**未配置时返回 `configured:false`，客户端自动降级纯 STUN 直连**，
所以这一步是可选增强，不配不影响现有功能。

## 一次性配置（手动，约 5 分钟）

1. Cloudflare Dashboard → **Realtime**（旧名 Calls）→ **TURN** →
   创建 TURN key（或 CLI：`npx cf realtime turn keys create --name centfox`）。
   记下返回的 key ID（`uid`）与 secret。
2. 把它们写进 relay Worker 的 secrets（在 `apps/remote-relay` 目录）：

   ```bash
   bunx wrangler secret put TURN_KEY_ID        # 粘贴 uid
   bunx wrangler secret put TURN_API_TOKEN     # 粘贴 secret
   ```

   也可以在 Dashboard → Workers → `centfox-remote-relay` →
   Settings → Variables and Secrets 里添加同名 secret。
   （代码也兼容 CF 文档的 `TURN_KEY_API_TOKEN` 命名，二选一即可。）
3. secret 写入即生效，无需重新部署；之后的 `wrangler deploy`
   不会清掉已设置的 secrets，deploy workflow 无需透传。
4. 验证：

   ```bash
   curl https://relay.centfox.aicentos.com/v2/turn-credentials
   # 期望 {"configured":true,"iceServers":[...],"expiresAt":...}
   ```

## 费用

- Cloudflare Realtime TURN 按中转流量计费（与 SFU 配合使用时有
  免费额度口径，以 Dashboard 当前定价为准）；只有打洞失败的会话
  才走中转，直连会话零 TURN 流量。
- 画面码率决定流量：远程桌面全屏动态画面约 1–5 Mbps，即每小时
  约 0.5–2 GB 中转流量。个人使用量级通常在免费/低费用区间，
  建议在 Dashboard 给 Realtime 设置用量告警。

## 安全口径

- 长期 TURN key 只存在 Worker secrets，永不下发客户端；客户端
  拿到的是 1 小时短期凭据，Worker 内缓存到过期前 5 分钟刷新。
- 端点无鉴权（桌面/Web 建连前都要拉）：按 IP 限流 30 次/分钟，
  且全网共用缓存凭据，滥用上限是 TTL 内借用 TURN 带宽。
- 凭据不进日志；响应 `Cache-Control: no-store`。
