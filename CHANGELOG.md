# Centfox Changelog

Centfox 使用独立版本号，与上游 Open Astravia 的版本号不对应；每版在此记录对应的上游基线。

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
