/** 拖放里的 Centfox 插件包：交给安装舞台处理，各页面自己的拖放区都要跳过它。 */
export function isPluginPackageFile(file: Pick<File, "name">): boolean {
	const name = file.name.toLowerCase();
	return name.endsWith(".centfoxpkg") || name.endsWith(".vettapkg");
}
