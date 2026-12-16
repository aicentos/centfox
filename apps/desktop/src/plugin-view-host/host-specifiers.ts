/**
 * 已构建的插件里写死的 `centfox-host://*` 导入。桌面由 Electron 协议（main/plugins/plugin-protocol.ts）提供，
 * 手机 WebView 里没有这个协议，构建时用 import map 把它们改指向同源的 shim 入口。
 * 键是 shim 入口名（shims/<名>.ts 的 `centfox-host-` 之后的部分），值是它顶替的全部说明符。
 */
export const SHIM_PREFIX = "centfox-host-";

export const HOST_SPECIFIERS: Readonly<Record<string, readonly string[]>> = {
	"plugin-sdk": ["centfox-host://plugin-sdk"],
	ui: ["centfox-host://ui", "centfox-host://centfox-ui"],
	"theme-ui-plugin": ["centfox-host://theme-ui-plugin"],
	react: ["centfox-host://react"],
	"react-jsx-runtime": ["centfox-host://react/jsx-runtime"],
	"react-jsx-dev-runtime": ["centfox-host://react/jsx-dev-runtime"],
};
