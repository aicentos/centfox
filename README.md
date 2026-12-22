> **Centfox** is a desktop AI agent by [Aicentos](https://aicentos.com), based on
> [Open Astravia](https://github.com/maomaochong-ai/open-astravia) (Apache-2.0).
> It ships with Aicentos provider presets built in — paste your Aicentos API key
> (from https://aicentos.com) in Settings and your models are ready to use, in
> both Claude format (`https://aicentos.com`) and OpenAI format
> (`https://aicentos.com/v1`). Upstream copyright and license notices are retained
> below and in [NOTICE](NOTICE). The original Centfox documentation follows.

<p align="center">
  <img src="docs/assets/banner-en.webp" alt="Centfox">
</p>

<h1 align="center">Centfox</h1>

<p align="center">
  A desktop AI agent for real work — local-first, extensible, and under your control.
</p>

<p align="center">
  <a href="https://centfox.aicentos.com"><img src="https://img.shields.io/badge/website-centfox.aicentos.com-0b7285" alt="Website"></a>
  <a href="https://centfox.aicentos.com/docs"><img src="https://img.shields.io/badge/docs-centfox.aicentos.com-f06449" alt="Documentation"></a>
  <img src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-lightgrey" alt="macOS, Windows, and Linux">
</p>

<p align="center">
  <a href="README.zh-CN.md">简体中文</a> ·
  <b>English</b> ·
  <a href="https://centfox.aicentos.com/download">Download</a> ·
  <a href="https://centfox.aicentos.com/docs/getting-started/">Get started</a> ·
  <a href="CONTRIBUTING.md">Contributing</a>
</p>

---

Centfox brings models, project files, local tools, and reusable capabilities into one desktop workspace. Use it for coding, documents, data, research, creative work, and repeatable workflows without giving up control of the environment where the work happens.

It is more than a chat interface: Centfox can inspect a workspace, use tools with visible permission boundaries, produce real files, and keep the execution trail available for review.

<p align="center">
  <img src="docs/assets/screenshot-main.webp" alt="Centfox">
</p>

## Why Centfox

| | What it means |
|---|---|
| **Local-first workspace** | Projects, sessions, files, and execution live in the environment you choose. |
| **One Aicentos key** | Paste your Aicentos API key and run every model on the platform — Claude and OpenAI formats are preset. Other providers and local inference still work too. |
| **Real tools and artifacts** | Work with code, documents, spreadsheets, media, commands, and generated files in one task flow. |
| **Reviewable execution** | Tool calls, plans, permissions, progress, results, and recovery paths remain visible. |
| **Reusable workflows** | Extend the agent with skills, MCP servers, plugins, themes, knowledge, batch tasks, and automation. |
| **Open client stack** | The desktop app, CLI, SDK, plugin system, themes, mobile client, and IM gateway are developed in this repository. |

## Start here

| I want to… | Start with |
|---|---|
| Use the desktop app | [Download for macOS, Windows, or Linux](https://centfox.aicentos.com/download), then follow [installation and first setup](https://centfox.aicentos.com/docs/getting-started/installation-and-updates/). |
| Complete a real task | Follow the [first-task walkthrough](https://centfox.aicentos.com/docs/getting-started/first-task/). |
| Understand the product | Read the [product guide](https://centfox.aicentos.com/docs/product/overview/) and [security and data boundaries](https://centfox.aicentos.com/docs/reference/security-and-data/). |
| Put work on a schedule | Start with [batch tasks](https://centfox.aicentos.com/docs/product/batch-tasks/) and [automation](https://centfox.aicentos.com/docs/product/automation/). |
| Build an extension | Choose between [skills, MCP, plugins, themes, SDK, RPC, and CLI](https://centfox.aicentos.com/docs/developers/overview/). |
| Contribute code | Read [`QUICKSTART.md`](QUICKSTART.md) and [`CONTRIBUTING.md`](CONTRIBUTING.md). |

### Run from source (repository access required)

Requires **Bun 1.3+** and **Node.js 20+**.

```bash
git clone https://github.com/aicentos/centfox.git
cd centfox
git switch centfox
bun install
cd apps/desktop
bun run dev
```

The development app uses `~/.centfox-dev` by default, keeping installed-app data in `~/.centfox` untouched. Root-level `bun run dev` watches core libraries; it does not launch Electron. See [`QUICKSTART.md`](QUICKSTART.md) for the complete setup and validation commands.

## What you can do

- **Work in projects and sessions.** Keep task history, files, context, artifacts, and execution details together, and return to where you left off.
- **Use local and external tools.** New sessions run tools in a sandbox by default; run commands, inspect files, connect MCP services, drive a real browser, and approve actions outside the project explicitly.
- **Handle professional artifacts.** Preview and work with source code, PDF, Office files, spreadsheets, images, audio, video, SVG, and generated UI on the design canvas.
- **Scale a proven task.** Run the same workflow across directories with [batch tasks](https://centfox.aicentos.com/docs/product/batch-tasks/), schedule it as [automation](https://centfox.aicentos.com/docs/product/automation/), or split the work with [swarm collaboration](https://centfox.aicentos.com/docs/product/swarm/).
- **Reuse organizational knowledge.** Build local [knowledge bases](https://centfox.aicentos.com/docs/product/knowledge-base/) and install skills, MCP servers, plugins, and bundles from [Capabilities](https://centfox.aicentos.com/docs/product/abilities/).
- **Keep working away from the desk.** Reach your sessions through the IM gateway or follow them from your [phone](https://centfox.aicentos.com/docs/product/remote-control/).

The public documentation has the current task guides: [browse all product capabilities](https://centfox.aicentos.com/docs/product/overview/).

## Swarm

Give one agent a big task and let it lead a team. The agent you are talking to becomes the **queen**: it splits up the work, sends out **workers** that run at the same time, checks the results, and reports back to you.

<p align="center">
  <img src="apps/docs-site/public/images/product/swarm-card-en.webp" width="80%" alt="Swarm card in a conversation, listing four tasks, the worker on each one, and overall progress">
</p>

- **Nothing to set up.** The queen decides how many workers to send and what each one does. Let Centfox start a swarm when the task suits it, or type `/` and pick **Swarm collaboration** yourself.
- **Workers talk to each other.** They ask and answer on a shared board, and you can read every message.
- **No overwritten files.** By default, each worker edits its own copy, and the queen merges finished changes into your project. You can undo a merge until the swarm ends.
- **Step in at any time.** Message the queen to change the plan, `@` a worker to talk to it directly, or pause the whole swarm.
- **Save what works.** Write down how a job should be divided as a swarm skill, in plain language, and reuse it with `/`.

<p align="center">
  <img src="apps/docs-site/public/images/product/swarm-panel-en.webp" alt="Swarm panel in three views: Overview with the goal and tasks, Board with messages between workers, and Hive map with each worker's status">
</p>

Swarms suit work that splits into separate parts, such as research, multi-page design, or a feature with a page and a server side. Every worker uses your model quota, so a single agent is faster and cheaper for small changes. See the [swarm guide](https://centfox.aicentos.com/docs/product/swarm/).

## Git and code review

Review what the agent changed, write the commit message, and commit without leaving the session.

<p align="center">
  <img src="docs/assets/git-graph.webp" alt="Centfox">
</p>

- **AI commit messages.** Click ✨ in the commit box and Centfox writes the message from your diff. It follows the rules in the project's `AGENTS.md` / `CLAUDE.md` first, then your own template, and matches the style of recent commits. Stop it at any time or edit the result, and pick the model it uses in settings. It never adds a session to your sidebar.
- **Review each turn.** See only the files changed in the last turn. Revert or restore them one by one, comment on specific lines, and send all your comments back to the agent at once.
- **Everyday Git in one panel.** Stage, discard, resolve conflicts, commit, amend, pull, and push. Switch branches and commit from the session's top bar too.
- **Commit graph.** Browse local and remote branches, and open any commit to see its files and diffs. Right-click to create a branch, check out, or reset; checkout and reset ask for confirmation first.

Staging only part of a file is not supported yet; use the built-in terminal for that.

### GitHub Workbench

The GitHub Workbench plugin lets you handle issues and pull requests without leaving Centfox. It is not preinstalled: open **Capabilities** in the sidebar, search for **GitHub Workbench**, and add it.

<p align="center">
  <img src="docs/assets/github-workbench.webp" width="49%" alt="Centfox">
  <img src="docs/assets/github-repository.webp" width="49%" alt="Centfox">
</p>

- **See what needs you.** Review requests, your own pull requests with failing CI or requested changes, mentions, and assignments, all in one list.
- **Hand it to the AI.** Triage an issue, draft a reply, review a pull request, or fix CI in a new session inside your local clone. The AI is told to draft first and wait for your confirmation before it posts, merges, or pushes.
- **Keep the repository beside your code.** The GitHub tab shows repository stats, the current branch's pull request and checks, and every issue. It can also draft a pull request with AI.
- **Confirm before anything changes.** Commenting, approving, merging, labeling, and closing from the workbench show the exact command first.

It requires the [GitHub CLI](https://cli.github.com/), signed in with `gh auth login`.

## Remote development

Open a folder on an SSH host as a project. The agent's commands, file edits, and searches run on that machine, while model keys and session history stay on your computer.

<p align="center">
  <img src="docs/assets/remote-development.webp" alt="Centfox">
</p>

- **Uses your existing SSH setup.** If `ssh host` works in your terminal, Centfox can connect. Import aliases from `~/.ssh/config`; jump hosts keep working.
- **Map remote ports to your computer.** The port mapping panel lists services running on the host with their process, command line, and start time. Map one with a click and preview it in the built-in browser, or stop the process holding a port.
- **A terminal on the host.** The session terminal opens in the remote project folder, and the Git panel works on the remote repository.
- **Background tasks keep running.** Dev servers the agent starts survive a dropped connection when Centfox's small helper can run on the host.

Remote hosts need Linux or macOS; you can connect from macOS, Windows, or Linux. Remote projects have no sandbox, so commands run with the permissions of your login account. See [platform support](https://centfox.aicentos.com/docs/reference/compatibility/).

## Design canvas

The design canvas is built into the desktop app. Describe the screens you need, and Centfox lays them out side by side. Every frame is a real React page rather than a picture.

<p align="center">
  <img src="docs/assets/design-gallery.webp" width="49%" alt="Centfox">
  <img src="docs/assets/design-canvas.webp" width="49%" alt="Centfox">
</p>

- **Design more than app screens.** Make mobile, watch, and desktop interfaces, landing pages, slides, and posters, and mix sizes in one design.
- **Point at what to change.** Select a frame or a single element and say what you want, or pin notes on the canvas for Centfox to work through.
- **Click through it.** Switch to interaction mode to follow real links between screens at preset device sizes.
- **Go back to any version.** Centfox saves a version after each change it completes, and restoring one keeps your current state too.
- **Take it with you.** Export images, PDF, or mockups, or send an `.astd` share file. The design itself is a folder of source files that can live in Git.

Open **Design** in the sidebar to start from a blank design or a ready-made style. See the [design canvas guide](https://centfox.aicentos.com/docs/product/design/).

### Designs for every device

The design canvas also covers multi-device work, with frames sized for each screen.

**Watch**

<p align="center">
  <img src="docs/assets/design-watch-sleep.webp" width="49%" alt="Centfox">
  <img src="docs/assets/design-watch-recorder.webp" width="49%" alt="Centfox">
</p>

**iPad & iPhone**

<p align="center">
  <img src="docs/assets/design-ipad-meeting.webp" width="72%" alt="Centfox">
  <img src="docs/assets/design-iphone-community.webp" width="25%" alt="Centfox">
</p>

### Logos

The design canvas works for logos and app icons as well.

<p align="center">
  <img src="docs/assets/design-logo-play.webp" width="49%" alt="Centfox">
  <img src="docs/assets/design-logo-hexagon.webp" width="49%" alt="Centfox">
</p>

## Automation and batch tasks

Once a task works in a normal session, put it on a schedule or run it across many folders.


**Automation: one task, on a schedule**

- **Pick when it runs.** Once, every few minutes, hourly, daily, weekly, monthly, or with a cron expression.
- **Start fresh or keep the context.** Each run can open a new session or continue in the same one.
- **Get the result where you chat.** Send it to an IM conversation or a group bot webhook.
- **Check what happened.** The run history shows successes, failures, and skipped or missed runs, and opens the session behind each run.

**Batch tasks: one prompt, many folders**

- **Every folder gets its own session.** Set the prompt, model, and timeout once, and choose how many run at the same time.
- **Check for real files.** List the files each folder must end up with; a task only counts as done when they exist.
- **Rerun only the failures.** Reset the failed folders without touching the finished ones.

Automations run on your computer, so Centfox must be open and the computer awake. Missed runs are recorded but not made up later. See the [automation](https://centfox.aicentos.com/docs/product/automation/) and [batch task](https://centfox.aicentos.com/docs/product/batch-tasks/) guides.

## Plugins

Plugins add new pages, panels, and agent tools to Centfox. Find them under **Capabilities** in the sidebar, next to skills, MCP connectors, and bundles.

<p align="center">
  <img src="docs/assets/abilities.webp" width="49%" alt="Centfox">
  <img src="docs/assets/plugin-detail.webp" width="49%" alt="Centfox">
</p>

- **Change more than the chat.** A plugin can add a full page, an activity or bottom panel, file previews, message cards, and top bar buttons.
- **Give the agent new abilities.** Plugins can register tools and hooks, and bundle skills and MCP servers. They can also connect model, image, video, and OCR services.
- **You approve the permissions.** Each plugin declares what it needs. You grant permissions when you enable it and can review them later.
- **Use your own sources.** Add a GitHub repository as an ability source, including private ones, or import an `.centfoxpkg` file.

Git, the design canvas, and the built-in browser are plugins too. Preinstalled plugins also include charts, Office/media/SVG previews, the plugin workbench, content creation, and action recording; they use the same extension points as third-party plugins.

## Extension model

Centfox exposes several extension levels so a simple workflow does not need to become a full plugin:

| Extension | Use it for | Guide |
|---|---|---|
| **Skill** | Teach the agent a repeatable method or domain workflow. | [Abilities](https://centfox.aicentos.com/docs/product/abilities/) |
| **MCP** | Connect external tools and data over a standard protocol. | [MCP connectors](https://centfox.aicentos.com/docs/product/mcp/) |
| **Plugin** | Extend the desktop UI, files, messages, tools, and host actions. | [Plugin development](https://centfox.aicentos.com/docs/plugins/overview/) |
| **Theme** | Replace the visual system and provide theme-specific pages. | [Theme development](https://centfox.aicentos.com/docs/themes/overview/) |
| **SDK / RPC / CLI** | Embed or drive the agent from another application or process. | [Developer paths](https://centfox.aicentos.com/docs/developers/overview/) |

### Build a plugin from any directory

You do not need this repository, or a Centfox source checkout, to build a plugin. Nor does an agent:

```bash
npx @centfox-org/plugin-cli init --id my-plugin --name "My Plugin"
cd my-plugin && npm install
npx centfox-plugin-cli docs      # where the manual is, and which SDK version it documents
npm run install:centfox          # build, package, install into the running desktop app
npx centfox-plugin-cli watch     # hot reload: the host loads the plugin from this directory
```

`init` also writes an `AGENTS.md`, so **any** coding agent — Claude Code, Cursor, or Centfox's own — picks the project up without host-side setup. The plugin manual ships inside `@centfox-org/plugin-sdk`, so the contract an agent reads is the contract the project compiles against; `docs` locates it rather than anyone hard-coding a `node_modules` path.

To publish several abilities from one repository, scaffold a marketplace:

```bash
npx @centfox-org/plugin-cli init hub --name my-market \
  --repository https://github.com/me/my-market --min-app-version 0.55.0
```

That lays down the index, the `abilities/` layout, a repository-level `AGENTS.md`, and CI running `centfox-plugin-cli sync --check`, which keeps `.centfox/marketplace.json` reconciled with each ability package. Development commands always act on the nearest ability directory, so working inside a marketplace is identical to working on a standalone plugin.

Plugins declare capabilities in `plugin.json`; privileged operations are authorized by the host and checked again at runtime. Plugins run inside the desktop renderer and should be treated as curated code, not as an arbitrary-code sandbox. Read the [plugin trust and permission model](https://centfox.aicentos.com/docs/plugins/manifest-and-permissions/) before distributing one.

## Data and build modes

Centfox is a local-first desktop client with no Centfox account or subscription. Paste your Aicentos API key to run the platform models, or point it at another provider or local inference. Model requests go to the endpoint you configure, and credentials remain in local credential storage.

Local-first does not mean zero network traffic. Model providers, MCP servers, plugins, webhooks, IM integrations, and update sources can each create their own data boundary. Review:

- [Security and data boundaries](https://centfox.aicentos.com/docs/reference/security-and-data/)
- [Configuration paths](https://centfox.aicentos.com/docs/reference/configuration-paths/)
- [Build modes and environment variables](docs/desktop/build-modes.en.md)
- [Security policy](SECURITY.md)

## Repository map

This is a Bun/TypeScript monorepo with additional Swift, Kotlin and Go applications. Dependencies point from applications toward reusable packages; `packages/*` never depend on `apps/*`.

| Area | Responsibility |
|---|---|
| [`apps/desktop`](apps/desktop) | Electron desktop host and renderer |
| [`apps/cli-host`](apps/cli-host) | CLI host for the coding agent |
| [`apps/docs-site`](apps/docs-site) | Next.js documentation site published at `centfox.aicentos.com/docs` |
| [`apps/mobile/client-apple`](apps/mobile/client-apple) | Native iOS client in Swift/SwiftUI (pairs with the desktop over LAN or relay, end-to-end encrypted) |
| [`apps/mobile/client-android`](apps/mobile/client-android) | Kotlin Multiplatform Android client (remote protocol v2; view and drive the desktop) |
| [`apps/im-gateway`](apps/im-gateway) | Go IM sidecar gateway |
| [`apps/remote-relay`](apps/remote-relay) | Cloudflare Worker / Durable Object relay that only forwards ciphertext |
| [`apps/ssh-helper`](apps/ssh-helper) | Remote helper for SSH projects (single static Go binary over SSH stdio) |
| [`apps/ssh-askpass`](apps/ssh-askpass) | SSH askpass helper for Windows (static Go build) |
| [`packages/ai`](packages/ai) · [`packages/agent`](packages/agent) | Provider abstraction and the agent loop |
| [`packages/coding-agent`](packages/coding-agent) · `packages/runtime-*` | Product composition, runtime contracts, tools, storage, MCP, and host adapters |
| [`packages/plugins`](packages/plugins) · [`packages/themes`](packages/themes) | Extension SDKs, presets, and themes |

Architecture details and public integration contracts live in the [developer documentation](https://centfox.aicentos.com/docs/developers/architecture/) and [`docs/adr/`](docs/adr/).

## Develop and contribute

Use Bun and the repository scripts; do not run bare `bun test` in this monorepo.

```bash
bun run check:quick              # changed-file lint and architecture guards
bun run check                    # full lint, types, and architecture guards
bun run test:pkg <package-name>  # focused package tests
bun run test:changed             # tests affected by the current diff
```

Pull requests target the **`centfox`** branch (`main` is a clean upstream mirror). The contribution map, test expectations, and review bar are in [`CONTRIBUTING.md`](CONTRIBUTING.md). Architecture and Agent collaboration rules are in [`AGENTS.md`](AGENTS.md).

For feedback, [contact Aicentos](mailto:aicentos.ai@gmail.com).

## Documentation

- [User and product guides](https://centfox.aicentos.com/docs/product/overview/)
- [Plugin development](https://centfox.aicentos.com/docs/plugins/overview/)
- [Theme development](https://centfox.aicentos.com/docs/themes/overview/)
- [SDK, RPC, CLI, and architecture](https://centfox.aicentos.com/docs/developers/overview/)
- [Troubleshooting](https://centfox.aicentos.com/docs/troubleshooting/)
- [`QUICKSTART.md`](QUICKSTART.md) for repository setup
- [`CONTRIBUTING.md`](CONTRIBUTING.md) for contributions
- [`docs/adr/`](docs/adr/) for architecture decisions

The documentation site also publishes [`llms.txt`](https://centfox.aicentos.com/docs/llms.txt), [`llms-full.txt`](https://centfox.aicentos.com/docs/llms-full.txt), and a Markdown representation of each page for Agent consumption.

## Credits and license

**Special thanks to [Open Astravia](https://github.com/maomaochong-ai/open-astravia) and [Open Vetta](https://github.com/openvetta/open-vetta).** Centfox is based on Open Astravia, which itself originates from Open Vetta: the desktop application, agent-team runtime, plugin SDK, theme system, and preset plugins come from that lineage, and have been rebranded for Aicentos and substantially extended here. Centfox would not exist without the foundation those projects laid; their copyright and Apache-2.0 license terms are retained, with full attribution in [`NOTICE`](NOTICE).

Centfox also builds on work from the wider open-source ecosystem, including pi, Codex CLI, MCP, Electron, React, Bun, models.dev, and the projects listed in [`NOTICE`](NOTICE). The complete third-party inventory and original notices live there.

Centfox is licensed under [Apache-2.0](LICENSE) (upstream attribution in [`NOTICE`](NOTICE)), and its repository is public at [github.com/aicentos/centfox](https://github.com/aicentos/centfox).

- **Friends & Links:** [LINUX DO](https://linux.do/) — a Chinese community for technology enthusiasts.

