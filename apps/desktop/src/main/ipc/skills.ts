import { execSync } from "node:child_process";
import { cpSync, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, sep } from "node:path";
import { getCentfoxHomePath } from "@centfox/action-rpc";
import { DOMAIN_SKILL_CAPABILITIES } from "@centfox-org/capability-sdk";
import AdmZip from "adm-zip";
import { ipcMain } from "electron";
import { recordAbilityInstall } from "../abilities/ability-ledger.js";
import { getBuiltinSkillPaths } from "../builtin-skills.js";
import { mainT } from "../i18n/index.js";
import { pluginAgentContributionService } from "../plugins/plugin-catalog.js";
import { parseCentfoxPkgManifest, verifyCentfoxPkg } from "../skills/centfoxpkg.js";
import { parseFrontmatter, rewriteFrontmatterDescription } from "../skills/skill-frontmatter.js";
import { installSkillFromMarketArchive, installSkillFromMarketSlug } from "../skills/skill-market-install.js";
import {
	getDesktopSkillService,
	getSkillBaseDir,
	readSkillsManifest,
	recordSkillResourceEvent,
	writeSkillsManifest,
} from "../skills/skill-service.js";
import {
	convertRegularSkillToSwarm,
	convertSwarmSkillToRegular,
	createSwarmSkill,
	previewSwarmSkillWrite,
	readSwarmSkill,
	updateSwarmSkill,
} from "../skills/swarm-skill-service.js";
import { allowProjectRoot } from "./fs.js";

function assertNonEmptyString(value: unknown, fieldName: string): asserts value is string {
	if (typeof value !== "string" || value.trim().length === 0) {
		throw new Error(`Invalid ${fieldName}`);
	}
}

const tmpBaseDir = join(getCentfoxHomePath(), "tmp");

function findShallowestSkillMd(rootDir: string): string | null {
	const holder: { best: { path: string; depth: number } | null } = { best: null };
	const walk = (dir: string, depth: number): void => {
		let entries: string[];
		try {
			entries = readdirSync(dir);
		} catch {
			return;
		}
		for (const entry of entries) {
			const full = join(dir, entry);
			let st: ReturnType<typeof statSync>;
			try {
				st = statSync(full);
			} catch {
				continue;
			}
			if (st.isFile() && entry === "SKILL.md") {
				if (!holder.best || depth < holder.best.depth) holder.best = { path: full, depth };
			} else if (st.isDirectory()) {
				walk(full, depth + 1);
			}
		}
	};
	walk(rootDir, 0);
	return holder.best?.path ?? null;
}

export function registerSkillsIpc(): () => void {
	const skills = getDesktopSkillService();
	// 允许通用 fs IPC 读取技能目录下的文件（用于 SKILL.md 预览等）
	allowProjectRoot(getSkillBaseDir());
	// 通用 Agent Skill（只读）预览：放行全局 ~/.agents/skills。
	allowProjectRoot(join(homedir(), ".agents", "skills"));
	for (const root of getBuiltinSkillPaths()) {
		allowProjectRoot(root);
	}

	ipcMain.handle("centfox:skills:list", async (_event, cwd: unknown) => {
		const resolvedCwd = typeof cwd === "string" && cwd.trim().length > 0 ? cwd : undefined;
		// Plugin skill packages live under system-plugins / ~/.centfox/plugins; allow
		// roots so slash/detail previews can read SKILL.md via fs IPC if needed.
		const pluginSkillPaths =
			pluginAgentContributionService.buildRuntimeConfig()?.skillPathContributions?.flatMap((c) => c.paths) ?? [];
		for (const root of pluginSkillPaths) {
			try {
				allowProjectRoot(root);
			} catch {
				// ignore invalid roots
			}
		}
		return skills.list(resolvedCwd);
	});

	ipcMain.handle(
		"centfox:skills:install-from-market",
		async (_event, name: unknown, archiveBuffer: unknown, _type: unknown, meta: unknown) => {
			assertNonEmptyString(name, "name");
			if (!(archiveBuffer instanceof ArrayBuffer) && !Buffer.isBuffer(archiveBuffer)) {
				throw new Error("Invalid archive buffer");
			}
			const metaObj = (meta != null && typeof meta === "object" ? meta : {}) as {
				alias?: string;
				marketDescription?: string;
				version?: string;
				sha256?: string;
			};
			const buffer = Buffer.isBuffer(archiveBuffer) ? archiveBuffer : Buffer.from(archiveBuffer as ArrayBuffer);
			await installSkillFromMarketArchive(name, "skill", buffer, metaObj);
		},
	);

	/** Action / 官方插件：按市场 slug 下载并安装能力（skill）。 */
	ipcMain.handle("centfox:skills:install-from-market-slug", async (_event, _type: unknown, slug: unknown) => {
		assertNonEmptyString(slug, "slug");
		return installSkillFromMarketSlug("skill", slug);
	});

	ipcMain.handle("centfox:skills:uninstall", async (_event, name: unknown) => {
		assertNonEmptyString(name, "name");
		await skills.uninstall(name);
	});

	ipcMain.handle("centfox:skills:toggle", async (_event, name: unknown) => {
		assertNonEmptyString(name, "name");
		return skills.toggle(name);
	});

	ipcMain.handle("centfox:skills:get-market-manifest", async () => {
		return skills.getManifest();
	});

	ipcMain.handle("centfox:skills:get-skill-md-path", async (_event, name: unknown) => {
		assertNonEmptyString(name, "name");
		const skillMd = join(getSkillBaseDir(), name, "SKILL.md");
		if (existsSync(skillMd)) {
			return skillMd;
		}
		// 通用 Agent Skill（只读）预览：回退到全局 ~/.agents/skills/<name>/SKILL.md。
		const agentSkillMd = join(homedir(), ".agents", "skills", name, "SKILL.md");
		if (existsSync(agentSkillMd)) {
			return agentSkillMd;
		}
		for (const builtinSkillDir of getBuiltinSkillPaths()) {
			const builtinSkillMd = join(builtinSkillDir, "SKILL.md");
			if (builtinSkillDir.endsWith(`${sep}${name}`) && existsSync(builtinSkillMd)) {
				return builtinSkillMd;
			}
		}
		throw new Error(`SKILL.md 不存在：${skillMd}`);
	});

	ipcMain.handle("centfox:skills:swarm:read", async (_event, name: unknown) => {
		assertNonEmptyString(name, "name");
		return readSwarmSkill(name);
	});

	ipcMain.handle("centfox:skills:swarm:preview", async (_event, request: unknown) => {
		const operation =
			typeof request === "object" && request !== null ? (request as { operation?: unknown }).operation : undefined;
		if (operation === "create") {
			return previewSwarmSkillWrite({
				operation,
				...DOMAIN_SKILL_CAPABILITIES.SWARM_CREATE.parseInput(request),
			});
		}
		if (operation === "update") {
			return previewSwarmSkillWrite({
				operation,
				...DOMAIN_SKILL_CAPABILITIES.SWARM_UPDATE.parseInput(request),
			});
		}
		throw new Error("Invalid operation");
	});

	ipcMain.handle("centfox:skills:swarm:create", async (_event, input: unknown) =>
		createSwarmSkill(DOMAIN_SKILL_CAPABILITIES.SWARM_CREATE.parseInput(input)),
	);

	ipcMain.handle("centfox:skills:swarm:update", async (_event, input: unknown) => {
		const { name, ...patch } = DOMAIN_SKILL_CAPABILITIES.SWARM_UPDATE.parseInput(input);
		return updateSwarmSkill(name, patch);
	});

	ipcMain.handle("centfox:skills:swarm:convert-to-regular", async (_event, name: unknown) => {
		assertNonEmptyString(name, "name");
		await convertSwarmSkillToRegular(name);
	});

	ipcMain.handle("centfox:skills:swarm:convert-from-regular", async (_event, name: unknown) => {
		assertNonEmptyString(name, "name");
		await convertRegularSkillToSwarm(name);
	});

	ipcMain.handle("centfox:skills:import-custom", async (_event, archiveBuffer: unknown) => {
		if (!(archiveBuffer instanceof ArrayBuffer) && !Buffer.isBuffer(archiveBuffer)) {
			throw new Error("Invalid archive buffer");
		}
		const buffer = Buffer.isBuffer(archiveBuffer) ? archiveBuffer : Buffer.from(archiveBuffer as ArrayBuffer);
		if (buffer.length < 2) throw new Error(mainT("skillImport.emptyArchive"));

		await mkdir(tmpBaseDir, { recursive: true });
		const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
		const extractDir = join(tmpBaseDir, `_import_${stamp}`);
		await mkdir(extractDir, { recursive: true });

		try {
			const isZip = buffer[0] === 0x50 && buffer[1] === 0x4b;
			const isGzip = buffer[0] === 0x1f && buffer[1] === 0x8b;

			if (isZip) {
				const zip = new AdmZip(buffer);
				// .centfoxpkg 技能包：带 centfoxpkg.json 清单时逐文件校验
				// SHA-256（及可选 Ed25519 签名），被篡改/增删文件直接拒绝。
				const manifestEntry = zip.getEntries().find((e) => e.entryName === "centfoxpkg.json");
				if (manifestEntry) {
					const manifest = parseCentfoxPkgManifest(manifestEntry.getData().toString("utf-8"));
					const entries = new Map<string, Buffer>();
					for (const entry of zip.getEntries()) {
						if (!entry.isDirectory && entry.entryName !== "centfoxpkg.json") {
							entries.set(entry.entryName, entry.getData());
						}
					}
					verifyCentfoxPkg(manifest, entries);
				}
				zip.extractAllTo(extractDir, true);
			} else if (isGzip) {
				const tmpFile = join(tmpBaseDir, `_import_${stamp}.tar.gz`);
				try {
					await writeFile(tmpFile, buffer);
					execSync(`tar -xzf "${tmpFile}" -C "${extractDir}"`, { timeout: 30000 });
				} finally {
					await rm(tmpFile, { force: true }).catch(() => {});
				}
			} else {
				throw new Error(mainT("skillImport.unsupportedFormat"));
			}

			const skillMdPath = findShallowestSkillMd(extractDir);
			if (!skillMdPath) throw new Error(mainT("skillImport.skillMdNotFound"));

			const fm = parseFrontmatter(readFileSync(skillMdPath, "utf-8"));
			if (!fm.name) throw new Error(mainT("skillImport.missingName"));
			if (!fm.description) throw new Error(mainT("skillImport.missingDescription"));
			if (!/^[a-z0-9-]{1,64}$/.test(fm.name)) {
				throw new Error(mainT("skillImport.invalidName"));
			}

			const skillsBaseDir = getSkillBaseDir();
			const targetDir = join(skillsBaseDir, fm.name);
			const manifest = readSkillsManifest();
			if (manifest[fm.name] || existsSync(targetDir)) {
				throw new Error(mainT("skillImport.alreadyExists", { name: fm.name }));
			}

			await mkdir(skillsBaseDir, { recursive: true });
			cpSync(dirname(skillMdPath), targetDir, { recursive: true });

			// 规范化落盘后的 SKILL.md：将 description 重写为 double-quoted，避免内含 `:` 等字符
			// 触发 agent 端 YAML 解析失败导致技能加载不出来。
			try {
				const targetSkillMd = join(targetDir, "SKILL.md");
				const original = readFileSync(targetSkillMd, "utf-8");
				const normalized = rewriteFrontmatterDescription(original, fm.description);
				if (normalized !== original) {
					writeFileSync(targetSkillMd, normalized, "utf-8");
				}
			} catch {
				// 规范化失败不阻塞导入，保留原始文件
			}

			manifest[fm.name] = {
				name: fm.name,
				version: fm.version || "0.0.0",
				installedAt: new Date().toISOString(),
				source: "custom",
				enabled: true,
				type: "skill",
				alias: fm.alias,
				description: fm.description,
			};
			writeSkillsManifest(manifest);
			recordAbilityInstall("skill", fm.name, fm.version || "0.0.0");
			recordSkillResourceEvent({
				name: fm.name,
				type: "skill",
				source: "custom",
				operation: "imported",
			});

			return { name: fm.name, type: "skill" as const };
		} finally {
			await rm(extractDir, { recursive: true, force: true }).catch(() => {});
		}
	});

	return () => {
		ipcMain.removeHandler("centfox:skills:list");
		ipcMain.removeHandler("centfox:skills:install-from-market");
		ipcMain.removeHandler("centfox:skills:install-from-market-slug");
		ipcMain.removeHandler("centfox:skills:uninstall");
		ipcMain.removeHandler("centfox:skills:toggle");
		ipcMain.removeHandler("centfox:skills:get-market-manifest");
		ipcMain.removeHandler("centfox:skills:get-skill-md-path");
		ipcMain.removeHandler("centfox:skills:import-custom");
		ipcMain.removeHandler("centfox:skills:swarm:read");
		ipcMain.removeHandler("centfox:skills:swarm:preview");
		ipcMain.removeHandler("centfox:skills:swarm:create");
		ipcMain.removeHandler("centfox:skills:swarm:update");
		ipcMain.removeHandler("centfox:skills:swarm:convert-to-regular");
		ipcMain.removeHandler("centfox:skills:swarm:convert-from-regular");
	};
}
