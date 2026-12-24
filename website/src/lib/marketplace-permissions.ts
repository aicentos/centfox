/**
 * 权限徽标与「能做什么 / 不会 / 要准备」三栏：全部从索引声明的 permissions 推导，
 * 不写死条目文案。未声明的敏感权限才进「不会」栏，且措辞是「未声明」，不替作者保证。
 */

import type { MarketItem } from "./marketplace-data";

export type PermissionBadge = {
	permission: string;
	label: { zh: string; en: string };
	/** sensitive = 值得用户多看一眼（联网、写文件、跑命令、读密钥等）。 */
	sensitive: boolean;
};

const LABELS: Record<string, { zh: string; en: string; sensitive?: boolean }> = {
	"network.fetch": { zh: "联网", en: "Network", sensitive: true },
	"fs.read": { zh: "读文件", en: "Read files", sensitive: true },
	"fs.write": { zh: "写文件", en: "Write files", sensitive: true },
	"workspace.read": { zh: "读工作区", en: "Read workspace", sensitive: true },
	"agent.command.run": { zh: "运行命令", en: "Run commands", sensitive: true },
	"agent.command.spawn": { zh: "启动进程", en: "Spawn processes", sensitive: true },
	"agent.session.read": { zh: "读会话", en: "Read sessions", sensitive: true },
	"agent.session.write": { zh: "写会话", en: "Write sessions", sensitive: true },
	"agent.systemPrompt.write": { zh: "改系统提示", en: "Edit system prompt", sensitive: true },
	"secrets.read": { zh: "读密钥", en: "Read secrets", sensitive: true },
	"secrets.write": { zh: "写密钥", en: "Write secrets", sensitive: true },
	"shell.openExternal": { zh: "打开外部链接", en: "Open external links" },
	"shell.open-external-app": { zh: "打开外部应用", en: "Open external apps", sensitive: true },
	"browser.read": { zh: "读浏览器", en: "Read browser", sensitive: true },
	"browser.interact": { zh: "操作浏览器", en: "Control browser", sensitive: true },
	"browser.profile.persist": { zh: "持久浏览器配置", en: "Persist browser profile", sensitive: true },
	"capture.offscreen": { zh: "离屏截图", en: "Offscreen capture", sensitive: true },
	"storage.read": { zh: "读插件存储", en: "Read plugin storage" },
	"storage.write": { zh: "写插件存储", en: "Write plugin storage" },
	"agent.tools.register": { zh: "注册工具", en: "Register tools" },
	"agent.toolHandler.execute": { zh: "执行工具", en: "Execute tools" },
	"agent.skills.control": { zh: "管理 Skills", en: "Manage Skills" },
	"agent.mcp.control": { zh: "管理 MCP", en: "Manage MCP" },
	"agent.hooks.register": { zh: "注册钩子", en: "Register hooks" },
	"agent.hookHandler.execute": { zh: "执行钩子", en: "Execute hooks" },
	"agent.tools.control": { zh: "管理工具", en: "Manage tools" },
	"agent.continuation.register": { zh: "续跑任务", en: "Continue tasks" },
	"ai.complete": { zh: "调用模型", en: "Call models" },
	"ai.models.list": { zh: "列模型", en: "List models" },
	"models.manage": { zh: "管理模型", en: "Manage models", sensitive: true },
	"models.gateway": { zh: "模型网关", en: "Model gateway", sensitive: true },
	"media.generate": { zh: "生成媒体", en: "Generate media" },
	"media.provider.register": { zh: "注册媒体服务", en: "Register media provider" },
	"ui.shortcuts.register": { zh: "注册快捷键", en: "Register shortcuts" },
};

/** 界面插槽类权限统一归为「界面面板」，不逐个刷屏。 */
function isUiSlot(permission: string): boolean {
	return permission.startsWith("ui.slot.") || permission.startsWith("ui.file-explorer.");
}

export function permissionBadges(permissions: readonly string[] | undefined): PermissionBadge[] {
	if (!permissions) return [];
	const badges: PermissionBadge[] = [];
	let uiSlotSeen = false;
	for (const permission of permissions) {
		if (isUiSlot(permission)) {
			if (!uiSlotSeen) {
				uiSlotSeen = true;
				badges.push({ permission: "ui.slot.*", label: { zh: "界面面板", en: "UI panel" }, sensitive: false });
			}
			continue;
		}
		const known = LABELS[permission];
		badges.push({
			permission,
			label: known ? { zh: known.zh, en: known.en } : { zh: permission, en: permission },
			sensitive: known?.sensitive ?? false,
		});
	}
	// 敏感的排前面，用户先看到要紧的。
	return badges.sort((a, b) => Number(b.sensitive) - Number(a.sensitive));
}

/** 「不会」栏核对的敏感权限清单。 */
const SENSITIVE_CHECKS = [
	"network.fetch",
	"fs.write",
	"agent.command.run",
	"agent.session.read",
	"secrets.read",
	"browser.interact",
] as const;

export type DetailColumns = {
	can: { zh: string[]; en: string[] };
	wont: { zh: string[]; en: string[] };
	prepare: { zh: string[]; en: string[] };
};

export function detailColumns(item: MarketItem): DetailColumns {
	const badges = permissionBadges(item.permissions);
	const sensitive = badges.filter((b) => b.sensitive);
	const can: DetailColumns["can"] = {
		zh: [item.description.zh].filter(Boolean),
		en: [item.description.en].filter(Boolean),
	};
	if (item.members?.length) {
		can.zh.push(`一次装齐 ${item.members.length} 个成员：${item.members.join("、")}`);
		can.en.push(`Installs ${item.members.length} members at once: ${item.members.join(", ")}`);
	}
	if (badges.length) {
		can.zh.push(`声明权限：${badges.map((b) => b.label.zh).join("、")}`);
		can.en.push(`Declared permissions: ${badges.map((b) => b.label.en).join(", ")}`);
	}

	const wont: DetailColumns["wont"] = { zh: [], en: [] };
	if (item.section === "themes") {
		wont.zh.push("声明式配色，无代码、无权限，不联网、不读文件");
		wont.en.push("Declarative colors only — no code, no permissions, no network or file access");
	} else if (item.permissions) {
		for (const permission of SENSITIVE_CHECKS) {
			if (!item.permissions.includes(permission)) {
				const label = LABELS[permission];
				wont.zh.push(`未声明「${label.zh}」权限`);
				wont.en.push(`Does not declare the “${label.en}” permission`);
			}
		}
		if (sensitive.length) {
			wont.zh.push("敏感权限会在客户端安装时逐项请你确认，不静默启用");
			wont.en.push("Sensitive permissions are confirmed item by item in the app, never enabled silently");
		}
	} else {
		wont.zh.push("索引未声明权限清单，安装时以客户端内展示为准");
		wont.en.push("The index declares no permission list; the in-app install prompt is authoritative");
	}

	const prepare: DetailColumns["prepare"] = { zh: [], en: [] };
	if (item.minAppVersion) {
		prepare.zh.push(`Centfox ${item.minAppVersion} 或更高版本`);
		prepare.en.push(`Centfox ${item.minAppVersion} or newer`);
	} else {
		prepare.zh.push("已安装 Centfox 桌面客户端（免费、免账号）");
		prepare.en.push("Centfox desktop installed (free, no account)");
	}
	if (item.pluginApiVersion) {
		prepare.zh.push(`Plugin API ${item.pluginApiVersion}`);
		prepare.en.push(`Plugin API ${item.pluginApiVersion}`);
	}
	if (item.section === "mcp") {
		prepare.zh.push("部分 MCP 服务需要你在客户端里填自己的服务地址或密钥");
		prepare.en.push("Some MCP servers ask for your own endpoint or key inside the app");
	}
	prepare.zh.push("点「在 Centfox 中安装」唤起客户端，在能力市场里确认权限后安装");
	prepare.en.push("Use “Install in Centfox” to open the app, then confirm permissions in the marketplace");
	return { can, wont, prepare };
}
