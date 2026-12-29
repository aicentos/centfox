import { isMac } from "@shared/lib/platform";
import { isCloudBuildEnabled } from "@/shared/feature-flags";

export type SetupWizardStepId =
	| "permissions"
	| "languageAppearance"
	| "login"
	| "aicentos"
	| "defaultModel"
	| "firstMessage"
	| "executionMode"
	| "sessionGrouping"
	| "welcome";

export interface GetSetupWizardStepsOptions {
	/** When true, omit the optional login step (already signed in). */
	readonly isLoggedIn?: boolean;
}

/**
 * 首启引导流：语言/外观 →（macOS 权限）→ 执行模式 →（云构建登录）→ 登录 Aicentos 并一键导入
 * 推荐分组 Key → 选默认模型 → 首条消息。welcome 不再单独成步，首条消息即收尾；
 * 类型保留 welcome 仅为兼容旧引用，步骤列表不再包含它。
 */
export function getSetupWizardSteps(options?: GetSetupWizardStepsOptions): readonly SetupWizardStepId[] {
	const base: readonly SetupWizardStepId[] = isMac
		? [
				"languageAppearance",
				"permissions",
				"executionMode",
				"sessionGrouping",
				"login",
				"aicentos",
				"defaultModel",
				"firstMessage",
			]
		: ["languageAppearance", "executionMode", "sessionGrouping", "login", "aicentos", "defaultModel", "firstMessage"];
	// lite 构建（无云服务）不引导云登录；已登录用户同样跳过。Aicentos 导入步两种构建都在。
	if (!isCloudBuildEnabled() || options?.isLoggedIn) {
		return base.filter((step) => step !== "login");
	}
	return base;
}
