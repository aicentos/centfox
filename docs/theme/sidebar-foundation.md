# 侧边栏主题化基座

侧边栏是主题系统最先落地的一块。它既是默认 UI，也是主题复用与替换的公共出口。
这份文档写清「哪一层负责什么」，新增侧边栏组件时按它对齐，避免把布局、行为、装饰混在一起。

## 目录

```txt
apps/desktop/src/renderer/domains/project/components/sidebar/
  Sidebar.tsx            connected 容器：取 model、按 region 决定用默认还是主题侧栏
  DefaultSidebar.tsx     props 驱动的默认侧栏
  useSidebarModel.ts     行为与状态（desktop 内部）
  types.ts               SidebarProps / SidebarClassNames
  add-project/  filters/  projects/  settings-menu/  update/

packages/theme-ui/src/sidebar/
  默认 UI 组件（props 驱动，主题可直接复用）
  SidebarSectionTriggerLabel.tsx   分组标题：名称 + 展开箭头
```

## 默认组合

入口保持很薄：

```tsx
export const Sidebar = memo(function Sidebar(props: SidebarProps): JSX.Element {
	const model = useSidebarModel(props);
	const ThemeSidebar = useThemeRegion("sidebar");
	if (ThemeSidebar) {
		return <ThemeSidebar classNames={props.classNames} model={model} onOpenSession={props.onOpenSession} />;
	}
	return <DefaultSidebar classNames={props.classNames} model={model} onOpenSession={props.onOpenSession} />;
});
```

由此成立的四条约束：

- `Sidebar` 是 desktop 内部的 connected 容器；主题不直接拿到它。
- 主题公开的 `useSidebarModel` 入口来自 `@centfox-org/theme-sdk/sidebar`，实现在 desktop 内部，经宿主注入。
- `DefaultSidebar` 是 props 驱动视图，只接收 model 与 actions。
- 主题可以复用默认视图，也可以通过 `regions.sidebar` 整个替换。

## Region Override

```ts
regions: {
  sidebar?: ComponentType<SidebarRegionProps>;
}
```

`SidebarRegionProps` 提供 `model`（视图模型与 actions）、`onOpenSession`（打开会话的公开动作）、
`classNames`（调用方传入的样式扩展）。区域组件不直接访问 store、router 或 IPC。

## Component Override

默认侧栏已接入两处细粒度替换点：

```ts
components: {
  "sidebar.navItem"?: typeof SidebarNavItemButton;
  "sidebar.settingsTrigger"?: typeof SettingsMenuTrigger;
}
```

替换组件必须兼容默认组件的 props：保留 `ref`、`onClick`、DOM props 与 `classNames`。
`settingsTrigger` 只负责触发，不承载弹层；点击直达设置页。

## Surface Slot 与装饰层

已定义的 slot：`sidebar.panel`、`sidebar.topBar`、`sidebar.navigation`、`sidebar.projects`、
`sidebar.bottomBar`、`sidebar.messageCenter`（预留）。

可主题化组件固定三层，装饰不参与布局、也不接收事件：

```txt
root        relative：尺寸 / 定位 / 圆角 / 基础背景 / 基础边框
decoration  absolute inset-0 z-0 pointer-events-none overflow-visible（ThemeSurface 在这里）
content     relative z-10：真实 UI 与必要裁剪，默认透明
```

**背景不要放在 content 层**：它在 decoration 之上，不透明背景会把装饰整层盖住。
需要面板底色放 root，需要裁剪放 content，需要图片边框 / 角图 / 纹理放 decoration。

## classNames

`SidebarProps.classNames` 覆盖的是「不想重写组件、只想调局部样式」的需求：`panel`、`panelContent`、
`topBar*`、`navigation`、`navItem*`、`projects*`、`bottomBar*` 等。它不能替代组件替换。

## 分区职责

```txt
SidebarPanel        外壳、resize、sidebar.panel surface
SidebarTopBar       品牌区、更新按钮、状态、折叠按钮
SidebarNavigation   导航区、选中指示器、导航按钮
ProjectsPanel       项目折叠区、新建项目、默认对话列表
SidebarBottomBar    工作空间切换、设置入口（直达设置页）
```

## 项目分组的折叠

- 折叠状态由父级持有，视图只接收 `expanded` 与 `onExpand` / `onCollapse`；
- 折叠动画走 `grid-template-rows: 1fr ↔ 0fr` + 延迟卸载子树，不做逐帧高度测量；
- 展开状态用名称旁的小箭头表示（`SidebarSectionTriggerLabel`），**不要顶替项目类型图标**：
  类型图标要常驻，否则展开态下看不出这是远程项目还是批量任务；
- 折叠内容在收起时 `inert` + `aria-hidden`，避免键盘焦点落进看不见的区域。
### 层级与背景约束

侧边栏可主题化区域必须遵守固定层级：

```txt
root:       relative，承载尺寸、定位、圆角、基础背景、基础边框
decoration: absolute inset-0 z-0 pointer-events-none overflow-visible
content:    relative z-10，默认透明，只负责真实 UI、布局和必要裁剪
```

背景不能默认设置在 content 层。原因是 content 层在 decoration 层之上，如果 content 层有不透明背景，会把装饰层完全盖住。

需要基础面板背景时，放在 root 层。需要裁剪内容时，放在 content 层。需要图片边框、角图、纹理、DOM 特效时，放在 decoration 层。

装饰层默认不能遮挡内容，也不能接收交互事件。只有明确的 overlay 装饰才允许通过主题配置提升层级，但需要单独评估遮挡和可点击区域。

## CornerImageFrame

实现位置：

```txt
packages/theme-ui/src/appearance/CornerImageFrame.tsx
```

当前已支持：

- `className`
- `contentClassName`
- `decoration`
- `imageUrl`
- 普通 `div` props 透传

它不应该绑定侧边栏业务，只是通用装饰容器。

## SidebarClassNames

为了让默认侧边栏组件可以被主题复用，`SidebarProps` 已支持 `classNames`：

```ts
export interface SidebarClassNames {
  bottomBar?: string;
  bottomBarSettings?: string;
  navigation?: string;
  navIndicator?: string;
  navItem?: string;
  navItemBadge?: string;
  navItemIcon?: string;
  navItemLabel?: string;
  panel?: string;
  panelContent?: string;
  projects?: string;
  projectsList?: string;
  projectsToolbar?: string;
  topBar?: string;
  topBarActions?: string;
  topBarBrand?: string;
  topBarClawButton?: string;
  topBarCollapseButton?: string;
}
```

使用示例：

```tsx
<Sidebar
  onOpenSession={openSession}
  classNames={{
    panel: "border-primary/40",
    projectsToolbar: "px-3",
    navItem: "rounded-lg"
  }}
/>
```

`classNames` 是低成本复用默认组件的能力。它不能替代组件 override，但能覆盖大量“不想重写组件，只想调整局部样式”的主题需求。

## 组件分区

当前默认侧边栏分为：

```txt
SidebarPanel
  外壳、resize、sidebar.panel surface

SidebarTopBar
  品牌区、更新按钮、Claw 状态、折叠按钮

SidebarNavigation
  导航区、选中指示器、导航按钮

ProjectsPanel
  项目折叠区、新建项目、默认对话列表

SidebarBottomBar
  设置入口（左）、工作空间切换（居中）、分组与排序菜单（右）
```

子目录职责：

```txt
add-project/
  新建项目菜单

filters/
  默认对话筛选器

message-center/
  消息中心触发器、弹层、tab、列表

projects/
  项目组、项目行、会话行

projects/panel/
  项目面板 model、默认会话、右键菜单

settings-menu/
  设置菜单触发器、弹层、主题、额度、账号、下载入口

update/
  侧边栏更新按钮
```

## 设计约定

- 简单组件给 `className`，复合组件给 `classNames`。
- 需要进入公共 UI 出口的组件必须导出 props 类型。
- 作为 trigger / button / row / focus target 的组件必须 `forwardRef`。
- props 不暴露 atom、router、IPC 或领域私有 hook；actions 用语义回调表达。
- 行为放 model hook，UI 只通过 props 使用数据与 actions。
- 用户可见文案一律走 i18n。
- 不保留无意义的 re-export 兼容壳。

## 尚未具备

- 从配置文件加载 appearance；
- 从远程主题包加载组件；
- 对项目行、会话行、消息气泡这类细粒度组件的统一 override 约定。

这些应在现有 slot 与 classNames 之上继续演进，而不是另起一套。
