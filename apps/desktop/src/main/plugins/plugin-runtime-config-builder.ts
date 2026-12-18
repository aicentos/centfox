import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type {
	AgentPluginMcpServerConfig,
	AgentPluginRuntimeConfig,
	McpServerContribution,
	SystemPromptBlock,
	SystemPromptOperation,
} from "@centfox/coding-agent/plugin-runtime";
import { parsePluginMcpServerConfig } from "@centfox-org/plugin-sdk/manifest";
import type { InstalledPlugin, PluginMcpServerConfig, PluginPermission } from "../../preload/api-types/plugins.js";
import type { PluginAgentContributionRegistry } from "./plugin-agent-contribution-registry.js";
import { arePluginCliProvidersReady } from "./plugin-cli-provider-readiness.js";

interface PluginRuntimeConfigLogger {
	debug(message: string, data?: Record<string, unknown>): void;
	warn(message: string, error?: unknown): void;
}

export interface PluginRuntimeConfigDependencies {
	plugins: readonly InstalledPlugin[];
	isContributionModeActive(pluginId: string): boolean;
	contributions: PluginAgentContributionRegistry;
	resolveResource(plugin: InstalledPlugin, relativePath: string): string;
	resolveMcpRoot(plugin: InstalledPlugin): string;
	resolveServiceMcp?: (plugin: InstalledPlugin, serviceId: string, path: string) => string | undefined;
	logger: PluginRuntimeConfigLogger;
}

export function summarizeAgentPluginRuntimeConfig(
	config: AgentPluginRuntimeConfig | undefined,
): Record<string, unknown> {
	return {
		systemPromptPlugins: config?.systemPromptContributions?.map((item) => item.pluginId) ?? [],
		skillPlugins: config?.skillPathContributions?.map((item) => item.pluginId) ?? [],
		toolPolicyPlugins: config?.toolPolicyContributions?.map((item) => item.pluginId) ?? [],
		toolContributions: config?.toolContributions?.map((tool) => `${tool.pluginId}:${tool.name}`) ?? [],
		continuationContributions:
			config?.continuationContributions?.map((provider) => `${provider.pluginId}:${provider.id}`) ?? [],
		systemPromptProviders:
			config?.systemPromptProviderContributions?.map((provider) => `${provider.pluginId}:${provider.id}`) ?? [],
		mcpServers: config?.mcpServerContributions?.map((item) => item.runtimeName) ?? [],
	};
}

export function buildPluginMcpRuntimeName(pluginId: string, localName: string): string {
	return `plugin-${normalizeMcpNameSegment(pluginId)}-${normalizeMcpNameSegment(localName)}`;
}

export function buildPluginRuntimeConfig(
	dependencies: PluginRuntimeConfigDependencies,
): AgentPluginRuntimeConfig | undefined {
	// 工作模式不参与插件贡献的组装：模式差异完全由 mode 系统提示词承担。
	const enabledPlugins = dependencies.plugins.filter(
		(plugin) =>
			plugin.enabled &&
			plugin.agent &&
			arePluginCliProvidersReady(plugin.id, plugin.cliProviders ?? []) &&
			dependencies.isContributionModeActive(plugin.id),
	);
	const enabledToolPlugins = dependencies.plugins.filter(
		(plugin) =>
			plugin.enabled &&
			arePluginCliProvidersReady(plugin.id, plugin.cliProviders ?? []) &&
			dependencies.isContributionModeActive(plugin.id),
	);
	dependencies.logger.debug("build runtime config start", {
		agentPlugins: enabledPlugins.map((plugin) => plugin.id),
		enabledPlugins: enabledToolPlugins.map((plugin) => plugin.id),
		dynamicToolPlugins: dependencies.contributions.getToolSummary(),
	});

	const systemPromptContributions: NonNullable<AgentPluginRuntimeConfig["systemPromptContributions"]> = [];
	const skillPathContributions: NonNullable<AgentPluginRuntimeConfig["skillPathContributions"]> = [];
	const toolPolicyContributions: NonNullable<AgentPluginRuntimeConfig["toolPolicyContributions"]> = [];
	const toolContributions: NonNullable<AgentPluginRuntimeConfig["toolContributions"]> = [];
	const continuationContributions: NonNullable<AgentPluginRuntimeConfig["continuationContributions"]> = [];
	const systemPromptProviderContributions: NonNullable<AgentPluginRuntimeConfig["systemPromptProviderContributions"]> =
		[];
	const mcpServerContributions: McpServerContribution[] = [];

	for (const plugin of enabledPlugins) {
		try {
			const agent = plugin.agent;
			if (!agent) continue;
			if (
				agent.systemPrompt &&
				(hasGrantedPermission(plugin, "agent.systemPrompt.write") ||
					hasGrantedPermission(plugin, "agent.systemPrompt.fullControl"))
			) {
				const operations: SystemPromptOperation[] = (agent.systemPrompt.promptPaths ?? []).map((path, index) => ({
					type: "addBlock",
					block: readPromptBlock(dependencies, plugin, path, index),
				}));
				if (operations.length > 0) systemPromptContributions.push({ pluginId: plugin.id, operations });
			}
			if (agent.skillPaths && hasGrantedPermission(plugin, "agent.skills.control")) {
				skillPathContributions.push({
					pluginId: plugin.id,
					paths: agent.skillPaths.map((path) => dependencies.resolveResource(plugin, path)),
					// 声明了技能路径却一字未提展示策略的插件，默认把技能当作「可直接用」：它除了
					// 这几份 SKILL.md 之外没有别的东西可展示，再默认隐藏就等于装完之后一个都看不到
					// （能力页与输入框同听）。写了策略（哪怕只是 defaultVisibility: hidden）的插件
					// 仍然完全按它自己的声明走。
					presentation: agent.skillPresentation ?? { defaultVisibility: "visible" },
				});
			}
			if (agent.toolPolicy && hasGrantedPermission(plugin, "agent.tools.control")) {
				toolPolicyContributions.push({
					pluginId: plugin.id,
					allow: agent.toolPolicy.allow,
					deny: agent.toolPolicy.deny,
				});
			}
			if (agent.mcpServers) {
				const mcp = buildMcpContributions(dependencies, plugin);
				mcpServerContributions.push(...mcp.contributions);
				// service 型 MCP 被 defer 时不能静默丢弃：同一插件的技能仍会注入会话，
				// 模型照技能找工具却找不到，只会回答「未提供工具」。注入一条宿主引导，
				// 让模型明确告诉用户去启动插件服务，而不是假装工具不存在或编造调用。
				if (mcp.deferred.length > 0) {
					systemPromptContributions.push({
						pluginId: plugin.id,
						operations: mcp.deferred.map((deferred, index) => ({
							type: "addBlock" as const,
							block: deferredServiceMcpGuidanceBlock(plugin, deferred, index),
						})),
					});
				}
			}
		} catch (error) {
			dependencies.logger.warn(`Skipping agent contribution for ${plugin.id}:`, error);
		}
	}

	for (const plugin of enabledToolPlugins) {
		if (!hasGrantedPermission(plugin, "agent.tools.register")) {
			dependencies.logger.debug("skip tool contributions: missing register permission", { pluginId: plugin.id });
			continue;
		}
		if (!hasGrantedPermission(plugin, "agent.toolHandler.execute")) {
			dependencies.logger.debug("skip tool contributions: missing execute permission", { pluginId: plugin.id });
			continue;
		}
		const registeredTools = dependencies.contributions.getTools(plugin.id);
		if (registeredTools.length === 0) {
			dependencies.logger.debug("skip tool contributions: no dynamic tools registered", { pluginId: plugin.id });
			continue;
		}
		for (const tool of registeredTools) {
			toolContributions.push({ ...tool, pluginId: plugin.id });
		}
	}

	for (const plugin of enabledToolPlugins) {
		if (
			!hasGrantedPermission(plugin, "agent.systemPrompt.write") &&
			!hasGrantedPermission(plugin, "agent.systemPrompt.fullControl")
		) {
			continue;
		}
		for (const provider of dependencies.contributions.getSystemPrompts(plugin.id)) {
			systemPromptProviderContributions.push({ ...provider, pluginId: plugin.id });
		}
	}

	for (const plugin of enabledToolPlugins) {
		if (!hasGrantedPermission(plugin, "agent.continuation.register")) continue;
		for (const provider of dependencies.contributions.getContinuations(plugin.id)) {
			continuationContributions.push({ ...provider, pluginId: plugin.id });
		}
	}

	const config: AgentPluginRuntimeConfig = {};
	if (systemPromptContributions.length > 0) config.systemPromptContributions = systemPromptContributions;
	if (skillPathContributions.length > 0) config.skillPathContributions = skillPathContributions;
	if (toolPolicyContributions.length > 0) config.toolPolicyContributions = toolPolicyContributions;
	if (toolContributions.length > 0) config.toolContributions = toolContributions;
	if (continuationContributions.length > 0) config.continuationContributions = continuationContributions;
	if (systemPromptProviderContributions.length > 0) {
		config.systemPromptProviderContributions = systemPromptProviderContributions;
	}
	if (mcpServerContributions.length > 0) config.mcpServerContributions = mcpServerContributions;
	const result = Object.keys(config).length > 0 ? config : undefined;
	dependencies.logger.debug("build runtime config done", summarizeAgentPluginRuntimeConfig(result));
	return result;
}

function normalizeMcpNameSegment(raw: string): string {
	const normalized = raw
		.trim()
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/-+/g, "-")
		.replace(/^-+|-+$/g, "");
	if (!normalized) throw new Error(`Invalid plugin MCP name segment: ${JSON.stringify(raw)}`);
	return normalized;
}

interface DeferredServiceMcp {
	localName: string;
	serviceId: string;
	displayName?: string;
	description?: string;
}

interface McpContributionResult {
	contributions: McpServerContribution[];
	deferred: DeferredServiceMcp[];
}

function buildMcpContributions(
	dependencies: PluginRuntimeConfigDependencies,
	plugin: InstalledPlugin,
): McpContributionResult {
	const declared = plugin.agent?.mcpServers;
	if (!declared) return { contributions: [], deferred: [] };
	if (!hasGrantedPermission(plugin, "agent.mcp.control")) {
		dependencies.logger.debug("skip mcp contributions: missing agent.mcp.control", { pluginId: plugin.id });
		return { contributions: [], deferred: [] };
	}

	let servers: Record<string, PluginMcpServerConfig>;
	try {
		if (typeof declared === "string") {
			const configPath = dependencies.resolveResource(plugin, declared);
			if (!existsSync(configPath)) {
				dependencies.logger.warn(`Plugin ${plugin.id}: MCP config missing at ${declared}`);
				return { contributions: [], deferred: [] };
			}
			const parsed: unknown = JSON.parse(readFileSync(configPath, "utf-8"));
			if (parsed == null || typeof parsed !== "object" || Array.isArray(parsed)) {
				dependencies.logger.warn(`Plugin ${plugin.id}: MCP config is not an object`);
				return { contributions: [], deferred: [] };
			}
			const map = (parsed as Record<string, unknown>).mcpServers;
			if (map == null || typeof map !== "object" || Array.isArray(map)) {
				dependencies.logger.warn(`Plugin ${plugin.id}: MCP config missing mcpServers object`);
				return { contributions: [], deferred: [] };
			}
			servers = {};
			for (const [name, value] of Object.entries(map as Record<string, unknown>)) {
				servers[name] = parsePluginMcpServerConfig(name, value);
			}
		} else {
			servers = declared;
		}
	} catch (error) {
		dependencies.logger.warn(`Plugin ${plugin.id}: failed to load MCP servers:`, error);
		return { contributions: [], deferred: [] };
	}

	const contributions: McpServerContribution[] = [];
	const deferred: DeferredServiceMcp[] = [];
	for (const [localName, config] of Object.entries(servers)) {
		try {
			const resolved = resolveMcpServerConfig(dependencies, plugin, config);
			if (!resolved) {
				dependencies.logger.debug("defer mcp contribution: plugin service is not ready", {
					pluginId: plugin.id,
					localName,
					serviceId: config.type === "service" ? config.serviceId : undefined,
				});
				// 清单里显式 disabled 的 server 是作者意图关闭，不需要引导用户去启动。
				if (config.type === "service" && !config.disabled) {
					deferred.push({
						localName,
						serviceId: config.serviceId,
						displayName: config.displayName,
						description: config.description,
					});
				}
				continue;
			}
			contributions.push({
				pluginId: plugin.id,
				localName,
				runtimeName: buildPluginMcpRuntimeName(plugin.id, localName),
				config: resolved,
			});
		} catch (error) {
			dependencies.logger.warn(`Plugin ${plugin.id}: skip MCP server '${localName}':`, error);
		}
	}
	return { contributions, deferred };
}

/**
 * service MCP 未就绪时的宿主引导块。
 *
 * 插件技能与工具是两条独立注入路径：技能不依赖服务、照常进会话，工具却要等
 * 服务 ready。没有这块，模型只看到技能里列的工具名、工具面里却没有，只能
 * 回答「未提供工具」且不给下一步。文案只用插件 id 与清单 displayName
 * （单行化、限长，避免清单文本把系统提示撑成多段指令）。
 */
function deferredServiceMcpGuidanceBlock(
	plugin: InstalledPlugin,
	deferred: DeferredServiceMcp,
	index: number,
): SystemPromptBlock {
	const label = singleLine(deferred.displayName) || deferred.localName;
	const description = singleLine(deferred.description);
	const lines = [
		`# Plugin tools unavailable: ${plugin.id} / ${label}`,
		"",
		`The enabled plugin "${plugin.id}" declares MCP tools (${label}${description ? `: ${description}` : ""}), ` +
			"but its managed local service is not ready yet, so those tools are NOT available in this session. " +
			"The plugin's skills may still be loaded and may reference these tools by name.",
		"",
		"- Do not claim the tools do not exist, and do not invent or simulate calls to them.",
		"- If the user's request needs these tools, tell them plainly (in their language) that the plugin " +
			"service has not started, and ask them to open the plugin's panel in Centfox (or toggle its " +
			"input-bar action) to start/finish setting up the service, then send the request again. " +
			"Once the service is ready, the tools are injected automatically into subsequent turns.",
		"- Work that does not need these tools can proceed normally.",
	];
	return {
		id: `plugin.${plugin.id}.serviceMcpUnavailable.${index + 1}`,
		type: "plugin",
		source: { kind: "plugin", pluginId: plugin.id },
		content: lines.join("\n"),
		priority: 850,
		enabled: true,
	};
}

function singleLine(value: string | undefined): string {
	if (!value) return "";
	return value.replace(/\s+/g, " ").trim().slice(0, 200);
}

function resolveMcpServerConfig(
	dependencies: PluginRuntimeConfigDependencies,
	plugin: InstalledPlugin,
	config: PluginMcpServerConfig,
): AgentPluginMcpServerConfig | undefined {
	if (config.type === "service") {
		const url = dependencies.resolveServiceMcp?.(plugin, config.serviceId, config.path);
		if (!url) return undefined;
		return {
			type: "http",
			url,
			disabled: config.disabled,
			autoApprove: config.autoApprove,
			startupTimeout: config.startupTimeout,
			debug: config.debug,
			displayName: config.displayName,
			description: config.description,
		};
	}
	const pluginRoot = dependencies.resolveMcpRoot(plugin);
	if (config.type === "http") return { ...config };
	return {
		...config,
		type: config.type,
		command: resolvePathArgument(pluginRoot, config.command),
		args: config.args?.map((argument) => resolvePathArgument(pluginRoot, argument)),
		cwd: resolvePathArgument(pluginRoot, config.cwd === undefined ? "." : config.cwd),
	};
}

function resolvePathArgument(pluginRoot: string, value: string): string {
	if (value.startsWith("/") || /^[a-zA-Z]:[\\/]/.test(value)) return value;
	if (
		value === "." ||
		value.startsWith("./") ||
		value.startsWith("../") ||
		value.includes("/") ||
		value.includes("\\")
	) {
		return resolve(pluginRoot, value);
	}
	return value;
}

function readPromptBlock(
	dependencies: PluginRuntimeConfigDependencies,
	plugin: InstalledPlugin,
	relativePath: string,
	index: number,
	options?: { id?: string; priority?: number; enabled?: boolean },
): SystemPromptBlock {
	const content = readFileSync(dependencies.resolveResource(plugin, relativePath), "utf-8");
	return {
		id: options?.id ?? `plugin.${plugin.id}.systemPrompt.${index + 1}`,
		type: "plugin",
		source: { kind: "plugin", pluginId: plugin.id },
		content,
		priority: options?.priority ?? 850,
		enabled: options?.enabled ?? content.trim().length > 0,
	};
}

function hasGrantedPermission(plugin: InstalledPlugin, permission: PluginPermission): boolean {
	return plugin.permissions.includes(permission) && plugin.grantedPermissions.includes(permission);
}
