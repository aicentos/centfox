# Changelog

All notable changes to `@centfox-org/ui` are documented in this file.

## [Unreleased]

### Added

- `./glass-button` 导出 `glassButtonSurfaceClass`：给没法直接用 `GlassButton` 的控件画成同一块材质。

### Fixed

- `Slider` 拖动改为 window 级指针监听并统一清理：指针移出滑块或捕获失败时拖动不再中断。
### Added

- `SessionTopPopoverContent` 新增可选的 `side`（默认 `bottom`），输入栏动作用它向上弹出同一款气泡。

## [0.1.7] — 2026-12-28

### Added

- `DropdownMenuRadioItem` 新增 `indicatorSide`：`start` 把选中标记放到左侧一列，右侧留给快捷键。默认仍贴右。
- 新增 `./glass-button` 子路径：`GlassButton`，单颗的玻璃按钮，`variant`（`glass` / `flat` / `ghost`）与 `ButtonGroup` 同一套外观；有文字是胶囊，纯图标是 28px 正圆，可带右侧附加图标。只从子路径导出，不进包根入口，插件运行时不提供。
- 新增 `./floating-panel` 子路径：`FloatingPanel` 与 `FloatingPanelButton`，与 `DropdownMenu` 同一块面（`variant` 取 `glass` / `flat`），由调用方自己定位，用于选区旁的操作条、可拖动的小窗。只从子路径导出，不进包根入口，插件运行时不提供。`DropdownMenu` 外观不变。


### Changed

- `SessionTopItem` 的气泡模式（`popoverContent`）改用与 `Tooltip` 同一套外观的点击气泡（`PopoverBubbleContent`）：带指向按钮的尖角，向下弹出、放不下时翻到上方，底色不透明（深色保留玻璃的投影与内阴影）。行为仍是点击浮层（可输入、可嵌套下拉与对话框），props 不变；`popoverClassName` 作用于气泡内的内容区（默认 `p-2.5`，滚动也在这一层）。插件顶栏动作的 `popover` 随宿主一起换外观，插件无需改动。

### Added

- `./session-top-item` 子路径新增 `SessionTopPopoverContent`（及 `SessionTopPopoverContentProps` / `SessionTopPopoverSize` 类型）：顶栏动作的点击气泡，`size` 取 `sm` / `md` / `lg` 宽度档位，供宿主在顶栏与收纳托盘共用。只从子路径导出，不进包根入口，插件运行时不提供。


## [0.1.0] — 2026-09-14

首次发布到 npm。此前它只作为 workspace 包在仓库内被引用，但官方能力市场里的 feishu 与 shimo
两个插件真的 import 了它的组件，没有它们在任何干净环境都装不上。

### Changed

- 包名由 `@centfox/ui` 改为 `@centfox-org/ui`：`@centfox` scope 不属于本账号，公开包统一发在
  `@centfox-org` 下（与 plugin-sdk / plugin-vite / plugin-cli 一致）。

### Added

- 共享 React 组件库，随包发布 TypeScript 源码（`files: ["src"]`），由消费方自行编译。
