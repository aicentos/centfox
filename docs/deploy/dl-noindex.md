# dl 下载域 noindex 配置

`dl.aicentos.com` 与 `dl.centfox.aicentos.com` 是 R2 桶 `centfox-downloads` 的自定义域名，
只放安装包与更新清单（`app/latest*.yml`）。R2 自定义域名无法设置响应头，
所以 `X-Robots-Tag: noindex` 只能靠 Cloudflare 规则在边缘注入，仓库代码里做不了。

## 推荐：Response Header Transform Rule（需 CF 账号权限执行）

Cloudflare Dashboard → aicentos.com 区域 → Rules → Transform Rules →
Modify Response Header → Create rule：

- 规则名：`dl noindex`
- 匹配条件（When incoming requests match…，选 Custom filter expression）：

  ```
  (http.host eq "dl.aicentos.com") or (http.host eq "dl.centfox.aicentos.com")
  ```

- 动作（Then…）：Set static
  - Header name：`X-Robots-Tag`
  - Value：`noindex, nofollow`

保存并 Deploy。验证：

```bash
curl -sI https://dl.centfox.aicentos.com/app/latest.yml | grep -i x-robots-tag
curl -sI https://dl.aicentos.com/app/latest.yml | grep -i x-robots-tag
# 期望两行都输出：x-robots-tag: noindex, nofollow
```

注意：

- 该规则只加响应头，不影响客户端自动更新（electron-updater 不看 robots 头）。
- 免费计划 Transform Rules 有条数上限，占用 1 条。
- 执行需要的权限：区域 Rules 编辑。现有 CI token 无此权限，需账号管理员手动加，
  或给 token 补 `Zone.Transform Rules: Edit` 后用 API 建。

## 备选：robots.txt 对象（不推荐单独用）

往 R2 桶根路径上传一个 `robots.txt` 对象（内容 `User-agent: *\nDisallow: /`），
两个 dl 域名根路径即可读到。评估：

- 可行且零规则占用，但只能阻止抓取、不能阻止已被收录 URL 的索引展示；
  且 `Disallow: /` 后爬虫读不到页面上的 noindex 信号，反而可能长期保留裸 URL 索引。
- 桶根目录多一个手工对象，后续清理/迁移时容易遗漏；上传需 R2 写权限。
- 结论：只作 Transform Rule 落地前的临时兜底，正式方案用上面的响应头规则。
