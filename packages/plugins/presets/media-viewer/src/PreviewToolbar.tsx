// 浮动毛玻璃工具栏统一走 SDK 共享组件（与 office/data/svg/model3d 同一套外观），
// 本地只保留旧名字转发，避免各预览组件改 import 路径。
export {
	PluginPreviewToolbar as PreviewToolbar,
	PluginPreviewToolbarLabel as ToolbarLabel,
	PluginPreviewToolbarSeparator as ToolbarSeparator,
} from "@centfox-org/plugin-sdk";
