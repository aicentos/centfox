# 设计风格库自有镜像

插件首选源：`https://dl.centfox.aicentos.com/design-templates/design-templates.json`
（R2 桶 `centfox-downloads`，前缀 `design-templates/`，与上游仓库根同构）。

## 同步步骤（主会话/运维执行）

1. 拉上游清单与资源：
   `git clone https://github.com/maomaochong-ai/astravia-design-system-templates`
2. 上传到 R2（注意清单改名到根目录）：
   - `.astravia/design-templates.json` → `design-templates/design-templates.json`
   - `templates/**` → `design-templates/templates/**`
   用 rclone（官方最新版，`disable_checksum = true`）或 wrangler r2 object put 批量同步。
3. 验证：
   `curl -I https://dl.centfox.aicentos.com/design-templates/design-templates.json` 应 200；
   抽查一个 `templates/<slug>/` 下的 binary 资源 200。
4. 上游更新后重跑 1–3 即可；插件 5 分钟 TTL + ETag 自动刷新。

镜像未上传期间插件自动回落上游 raw/jsDelivr 真实地址，风格库可用。
