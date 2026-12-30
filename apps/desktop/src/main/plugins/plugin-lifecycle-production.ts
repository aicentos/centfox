import { logAbilityInstallFailed, logAbilityInstallStarted } from "../abilities/ability-lifecycle-log.js";
import { recordAppMonitorEvent } from "../app-monitor/app-monitor-service.js";
import { getAppLogger } from "../logger.js";
import { getProviderGatewayService } from "../models/provider-gateway-host.js";
import { stopAllSpawnsForPlugin } from "./command-spawner.js";
import { destroyOffscreenSessionsForPlugin } from "./offscreen-capture-service.js";
import type { PluginActionService } from "./plugin-action-service.js";
import {
	applyPluginSetup,
	grantPluginCommands,
	grantPluginPermissions,
	installPluginFromArchive,
	installPluginFromPath,
	installPluginFromUrl,
	listPlugins,
	pluginAgentContributionService,
	reloadPlugin,
	revokePluginCommands,
	revokePluginPermissions,
	setPluginEnabled,
	uninstallPlugin,
} from "./plugin-catalog.js";
import { pluginCliProviderService } from "./plugin-cli-provider-service.js";
import { stopPluginDevWatch } from "./plugin-dev-watch.js";
import { clearPluginHostData } from "./plugin-host-data.js";
import { type PluginLifecycleDependencies, PluginLifecycleService } from "./plugin-lifecycle-service.js";
import { refreshAgentPlugins } from "./plugin-runtime-service.js";
import { PluginServiceMcpEnsurer } from "./plugin-service-mcp-ensure.js";
import { pluginServiceProviderService } from "./plugin-service-provider-service.js";

pluginAgentContributionService.setServiceMcpResolver((plugin, serviceId, path) => {
	try {
		return pluginServiceProviderService.connection(plugin.id, serviceId).baseUrl + path;
	} catch {
		return undefined;
	}
});

pluginServiceProviderService.onStatusChange(() => {
	refreshAgentPlugins({ reason: "plugin-service-status" });
});

/**
 * 已启用插件的 service 型 MCP 由宿主拉起（与 CLI provider ensure 同口径）：
 * 否则技能注入普通会话、工具却因服务没启动被 defer，模型只能说「未提供工具」。
 * 服务进入 ready 后上面的 onStatusChange 会 refresh，工具随之注入。
 */
const pluginServiceMcpEnsurer = new PluginServiceMcpEnsurer({
	listPlugins,
	isContributionModeActive: (pluginId) => pluginAgentContributionService.isContributionModeActive(pluginId),
	getStatus: (pluginId, serviceId) => pluginServiceProviderService.getStatus(pluginId, serviceId),
	installBundled: (pluginId, serviceId) => pluginServiceProviderService.installBundledArtifacts(pluginId, serviceId),
	start: (pluginId, serviceId) => pluginServiceProviderService.start(pluginId, serviceId),
	logger: getAppLogger("plugin"),
});

/** App 启动时对全部已启用插件 ensure 一次 service MCP。 */
export function ensureEnabledPluginServiceMcp(): void {
	pluginServiceMcpEnsurer.ensureEnabled();
}

/** 单个插件在贡献模式激活等时点 ensure service MCP。 */
export function ensurePluginServiceMcp(pluginId: string): void {
	pluginServiceMcpEnsurer.ensurePlugin(pluginId);
}

const dependencies: Omit<PluginLifecycleDependencies, "allowFinalStorage"> = {
	listPlugins,
	installFromArchive: installPluginFromArchive,
	installFromUrl: installPluginFromUrl,
	installFromPath: installPluginFromPath,
	uninstall: (id) => {
		uninstallPlugin(id);
		clearPluginHostData(id);
	},
	setEnabled: setPluginEnabled,
	grantPermissions: grantPluginPermissions,
	revokePermissions: revokePluginPermissions,
	grantCommands: grantPluginCommands,
	revokeCommands: revokePluginCommands,
	applySetup: applyPluginSetup,
	reload: reloadPlugin,
	stopDevWatch: stopPluginDevWatch,
	stopSpawns: stopAllSpawnsForPlugin,
	ensureCliProviders: (id) => pluginCliProviderService.ensurePlugin(id),
	ensureServiceMcp: (id) => pluginServiceMcpEnsurer.ensurePlugin(id),
	stopCliProviders: (id) => pluginCliProviderService.disablePlugin(id),
	stopServices: (id) => pluginServiceProviderService.disablePlugin(id),
	destroyOffscreenSessions: destroyOffscreenSessionsForPlugin,
	removeProviderGateways: (id) => getProviderGatewayService().removePlugin(id),
	hardRevokeAgentHandlers: (id, reason, kinds) => {
		pluginAgentContributionService.hardRevokeHandlers(id, reason, kinds);
	},
	refreshRuntime: refreshAgentPlugins,
	recordEvent: recordAppMonitorEvent,
	logInstallStarted: logAbilityInstallStarted,
	logInstallFailed: logAbilityInstallFailed,
};

export function createPluginLifecycleService(
	pluginActionService: PluginActionService,
	allowFinalStorage: PluginLifecycleDependencies["allowFinalStorage"],
): PluginLifecycleService {
	return new PluginLifecycleService(pluginActionService, { ...dependencies, allowFinalStorage });
}
