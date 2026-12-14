# Centfox Changelog

Centfox 使用独立版本号，与上游 Open Astravia 的版本号不对应；每版在此记录对应的上游基线。

## [0.1.1] - 2026-12-14

- 桌宠、光标、像素图标换成小狐狸；官网与文档站改版（SEO/AI 发现、任务分组指南）。
- 插件市场口径明确为社区市场；关于页可直达文档/下载/反馈。

## [0.1.0] - 2026-12-14

- 首个 Centfox 版本，基于 Open Astravia **0.6.49**（上游基线 commit `9949625`）。
- 全量改名 Centfox（包名 `@centfox/*`、appId `com.aicentos.centfox`、数据目录 `~/.centfox`）。
- 内置 Aicentos 双协议预置：Claude 格式（`https://aicentos.com`）与 OpenAI 格式（`https://aicentos.com/v1`），导入 key 即可拉取模型。
- 遥测默认关闭，Cloud 账号系统默认禁用（lite 形态）。
