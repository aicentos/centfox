import { extname } from "node:path";

/** 插件包扩展名常量单独成模块，避免主进程入口为了识别 argv 提前加载完整插件安装器。 */
export const CENTFOX_PLUGIN_PACKAGE_EXTENSION = ".centfoxpkg";
/** 上游 Vetta 插件包扩展名：兼容识别，安装路径与 .centfoxpkg 相同。 */
export const LEGACY_VETTA_PLUGIN_PACKAGE_EXTENSION = ".vettapkg";

export function isCentfoxPluginPackagePath(filePath: string): boolean {
	const extension = extname(filePath).toLowerCase();
	return extension === CENTFOX_PLUGIN_PACKAGE_EXTENSION || extension === LEGACY_VETTA_PLUGIN_PACKAGE_EXTENSION;
}
