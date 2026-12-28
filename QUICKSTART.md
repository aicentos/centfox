# Quickstart

<p align="center"><b>English</b> · <a href="QUICKSTART.zh-CN.md">简体中文</a></p>

Two ways in: install a build, or run the desktop app from this repository.

## Use the app

Installers for macOS, Windows, and Linux:

**→ [centfox.aicentos.com](https://centfox.aicentos.com)**

Official installers are published on the website CDN. After install, the setup wizard walks through model configuration (BYOK) and permissions. Product guides: [centfox.aicentos.com/docs](https://centfox.aicentos.com/docs).

Centfox uses the **lite** build. Enter an Aicentos key in model settings. No Centfox account is required.

## Develop from source (private repository access required)

Requires **Bun 1.3+** and **Node 20+**. macOS, Windows, and Linux are supported.

```bash
git clone https://github.com/aicentos/centfox.git
cd centfox
git switch centfox
bun install
```

### Desktop app

```bash
cd apps/desktop
bun run dev
```

That starts the Vite renderer, the theme dev server, and Electron together. The process uses `~/.centfox-dev`, so your installed-app data in `~/.centfox` is left alone.

| Command | Data root | When to use it |
|---|---|---|
| `bun run dev` | `~/.centfox-dev` | Default sandbox |
| `bun run dev:home` | `~/.centfox` | You want the dev build to read and write real user data |
| `bun run dev:home --pure` | `~/.centfox` | Same, without plugin hot reload; saves about 2 GB of memory when you are not working on plugins |

`bun run dev` **at the repository root** only watches core libraries. It does not launch the app.

### Documentation site

```bash
bun run --cwd apps/docs-site dev
```

Opens on `http://127.0.0.1:4321`. Public docs live in `apps/docs-site/content/docs/`.

### Checks you will actually run

```bash
bun run check:quick        # Biome + architecture guards on changed files
bun run check              # lint + types + guards, before a PR
bun run test:pkg ai        # one package; `bun run test:pkg --list` shows names
```

Do not run bare `bun test`. On Windows it is the wrong runner; use `bun scripts/quality/run-vitest.mjs --run <file>` or `bun run test:pkg`.

Packaging, environment variables, and the lite/full flag: [Build Modes](docs/desktop/build-modes.en.md). Contribution map and PR bar: [CONTRIBUTING.md](CONTRIBUTING.md).
