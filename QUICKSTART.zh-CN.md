# 快速开始

<p align="center"><a href="QUICKSTART.md">English</a> · <b>简体中文</b></p>

两条路：安装现成构建，或从本仓库跑桌面应用。

## 直接使用

macOS、Windows、Linux 安装包：

**→ [centfox.aicentos.com](https://centfox.aicentos.com)**

官方安装包发布在官网 CDN。安装后引导会带你配置模型（BYOK）和权限。产品文档：[centfox.aicentos.com/docs](https://centfox.aicentos.com/docs)。

Centfox 使用 **lite** 形态，在模型配置中填入 Aicentos Key 即可使用，无需注册 Centfox 账户。

## 从源码开发（需私有仓库访问权限）

需要 **Bun 1.3+** 和 **Node 20+**。支持 macOS、Windows、Linux。

```bash
git clone https://github.com/aicentos/centfox.git
cd centfox
git switch centfox
bun install
```

### 桌面应用

```bash
cd apps/desktop
bun run dev
```

会同时启动 Vite renderer、主题开发服务器和 Electron。数据目录是 `~/.centfox-dev`，不会动已安装应用的 `~/.centfox`。

| 命令 | 数据根 | 什么时候用 |
|---|---|---|
| `bun run dev` | `~/.centfox-dev` | 默认沙箱 |
| `bun run dev:home` | `~/.centfox` | 希望开发构建读写真实用户数据 |
| `bun run dev:home --pure` | `~/.centfox` | 同上，但不开插件热更新；不改插件时可省约 2GB 内存 |

仓库**根目录**的 `bun run dev` 只监视核心库，不会启动应用。

### 文档站

```bash
bun run --cwd apps/docs-site dev
```

默认 `http://127.0.0.1:4321`。公开文档在 `apps/docs-site/content/docs/`。

### 实际会跑的检查

```bash
bun run check:quick        # 对改动文件跑 Biome + 架构守卫
bun run check              # 开 PR 前：lint + 类型 + 守卫
bun run test:pkg ai        # 单包；`bun run test:pkg --list` 查看包名
```

不要直接跑 `bun test`。Windows 上会用错 runner；请用 `bun scripts/quality/run-vitest.mjs --run <file>` 或 `bun run test:pkg`。

打包、环境变量和 lite/full 开关：[构建模式](docs/desktop/build-modes.md)。贡献地图和 PR 门槛：[CONTRIBUTING.zh-CN.md](CONTRIBUTING.zh-CN.md)。
