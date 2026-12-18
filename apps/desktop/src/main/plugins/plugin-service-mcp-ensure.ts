import type { PluginServiceStatus } from "@centfox-org/plugin-sdk";
import type { InstalledPlugin } from "../../preload/api-types/plugins.js";

/**
 * Service 型插件 MCP 的宿主 ensure。
 *
 * 背景：`agent.mcpServers` 里 `type: "service"` 的 server 只在受管服务进入
 * `ready` 后才物化成 MCP 贡献（见 plugin-runtime-config-builder 的 defer 分支）。
 * stdio/http 型 MCP 随插件启用自动进会话，service 型却没人负责把服务拉起来——
 * 插件的技能照常注入普通会话，工具却静默缺席，模型只能回答「未提供工具」。
 *
 * 本模块把「已启用 + 已授 agent.mcp.control + 贡献模式激活」的 service MCP
 * 服务在宿主侧拉起，与 CLI provider 的 ensure 同一口径。克制一条：
 * - 服务运行时未安装时先从插件包内自动安装载荷（artifact 随包分发、
 *   install 做 sha256 校验）再启动；包内缺载荷才退回插件自己的安装引导，
 *   不打 failed 污染状态。
 * - 只在启动 / 启用 / 安装 / 重载 / 授权 / 贡献模式激活这些明确时点 ensure，
 *   不在每次 runtime refresh 时 ensure：用户在会话中手动停止服务后，
 *   宿主不会立刻把它拉回来。
 */

export interface PluginServiceMcpTarget {
	pluginId: string;
	localName: string;
	serviceId: string;
}

export interface PluginServiceMcpEnsureDependencies {
	listPlugins(): readonly InstalledPlugin[];
	isContributionModeActive(pluginId: string): boolean;
	getStatus(pluginId: string, serviceId: string): Promise<PluginServiceStatus>;
	installBundled(pluginId: string, serviceId: string): Promise<PluginServiceStatus>;
	start(pluginId: string, serviceId: string): Promise<PluginServiceStatus>;
	logger: {
		debug(message: string, data?: Record<string, unknown>): void;
		warn(message: string, error?: unknown): void;
	};
}

/** 收集当前应被宿主拉起的 service MCP 目标（内联声明；`.mcp.json` 文件型声明不在此列）。 */
export function collectPluginServiceMcpTargets(
	plugins: readonly InstalledPlugin[],
	isContributionModeActive: (pluginId: string) => boolean,
	onlyPluginId?: string,
): PluginServiceMcpTarget[] {
	const targets: PluginServiceMcpTarget[] = [];
	for (const plugin of plugins) {
		if (onlyPluginId !== undefined && plugin.id !== onlyPluginId) continue;
		if (!plugin.enabled || !isContributionModeActive(plugin.id)) continue;
		if (!plugin.permissions.includes("agent.mcp.control")) continue;
		if (!plugin.grantedPermissions.includes("agent.mcp.control")) continue;
		const declared = plugin.agent?.mcpServers;
		if (!declared || typeof declared === "string") continue;
		for (const [localName, config] of Object.entries(declared)) {
			if (config.type !== "service" || config.disabled) continue;
			targets.push({ pluginId: plugin.id, localName, serviceId: config.serviceId });
		}
	}
	return targets;
}

export class PluginServiceMcpEnsurer {
	private readonly inFlight = new Map<string, Promise<void>>();

	constructor(private readonly dependencies: PluginServiceMcpEnsureDependencies) {}

	/** 启动时对全部已启用插件 ensure 一次（fire-and-forget，失败只记日志）。 */
	ensureEnabled(): void {
		for (const target of this.targets()) void this.ensureTarget(target);
	}

	/** 单个插件在启用/安装/重载/授权/贡献模式激活后 ensure。 */
	ensurePlugin(pluginId: string): void {
		for (const target of this.targets(pluginId)) void this.ensureTarget(target);
	}

	private targets(onlyPluginId?: string): PluginServiceMcpTarget[] {
		return collectPluginServiceMcpTargets(
			this.dependencies.listPlugins(),
			(pluginId) => this.dependencies.isContributionModeActive(pluginId),
			onlyPluginId,
		);
	}

	private ensureTarget(target: PluginServiceMcpTarget): Promise<void> {
		const key = `${target.pluginId}:${target.serviceId}`;
		const current = this.inFlight.get(key);
		if (current) return current;
		let operation: Promise<void>;
		operation = this.performEnsure(target)
			.catch((error: unknown) => {
				this.dependencies.logger.warn(
					`Plugin ${target.pluginId}: failed to ensure service MCP '${target.localName}':`,
					error,
				);
			})
			.finally(() => {
				if (this.inFlight.get(key) === operation) this.inFlight.delete(key);
			});
		this.inFlight.set(key, operation);
		return operation;
	}

	private async performEnsure(target: PluginServiceMcpTarget): Promise<void> {
		const status = await this.dependencies.getStatus(target.pluginId, target.serviceId);
		if (status.phase !== "stopped" && status.phase !== "failed") {
			this.dependencies.logger.debug("skip service MCP ensure: service not startable now", {
				pluginId: target.pluginId,
				localName: target.localName,
				serviceId: target.serviceId,
				phase: status.phase,
			});
			return;
		}
		if (!status.installed) {
			// 载荷随插件包分发，宿主自动安装（sha256 校验在 install 内），
			// 不必等用户打开面板由插件 UI 回传文件。包内缺载荷时只记日志，
			// 退回 runtime config 的引导提示，不打 failed。
			this.dependencies.logger.debug("ensure service MCP: installing bundled runtime payload", {
				pluginId: target.pluginId,
				localName: target.localName,
				serviceId: target.serviceId,
			});
			try {
				const installed = await this.dependencies.installBundled(target.pluginId, target.serviceId);
				if (!installed.installed) return;
			} catch (error) {
				this.dependencies.logger.warn(
					`Plugin ${target.pluginId}: bundled service payload install failed, leaving plugin install flow in charge:`,
					error,
				);
				return;
			}
		}
		this.dependencies.logger.debug("ensure service MCP: starting managed service", {
			pluginId: target.pluginId,
			localName: target.localName,
			serviceId: target.serviceId,
			phase: status.phase,
		});
		// start 内部幂等；进入 ready 后 onStatusChange 会 refresh runtime，
		// MCP 贡献随之注入后续会话组装。
		await this.dependencies.start(target.pluginId, target.serviceId);
	}
}
