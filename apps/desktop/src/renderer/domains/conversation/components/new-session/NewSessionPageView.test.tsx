// @vitest-environment jsdom
/**
 * 新会话页的背景只由「设置 - 外观 - 纹理」决定：聊天背景是对话页的墙纸，
 * 两档同时选上时不能在这里叠成两层。
 * 分支选择器（ADR-0172）住进输入框工具栏左侧的 command 按钮右边：
 * 选项行只留模式、项目与智能体，分支不再和它们竞争宽度。
 */
import { cleanup, render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { createElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NewSessionContextBlockModel } from "./useNewSessionContextBlock";
import type { NewSessionWorktreeModel } from "./worktree/useNewSessionWorktree";
import { OPTIONS_ROW_STACK_WIDTH } from "./constants";
import type * as StandaloneActivityAtoms from "@shared/store/standalone-activity-atoms";

vi.mock("@centfox-org/theme-ui/chat/NewSessionPageLayoutView", () => ({
	NewSessionPageLayoutView: ({
		background,
		hero,
		dropZone,
		inputBar,
	}: {
		background?: ReactNode;
		hero?: ReactNode;
		dropZone?: (children: ReactNode) => ReactNode;
		inputBar?: ReactNode;
	}) => (
		<>
			<div data-testid="background-slot">{background}</div>
			{dropZone?.(
				<div data-testid="layout-children">
					{hero}
					{inputBar}
				</div>,
			)}
		</>
	),
}));

vi.mock("@centfox-org/theme-sdk", () => ({
	useThemeComponent: (_key: string, fallback: unknown) => fallback,
}));

vi.mock("motion/react", () => ({
	motion: new Proxy(
		{},
		{
			get:
				(_target, tag: string) =>
				({ children, ...rest }: { children?: ReactNode; [key: string]: unknown }) =>
					createElement(tag, domProps(rest), children),
		},
	),
	useReducedMotion: () => true,
}));

function domProps(props: Record<string, unknown>): Record<string, unknown> {
	const motionOnly = new Set(["animate", "exit", "initial", "transition", "variants"]);
	return Object.fromEntries(Object.entries(props).filter(([key]) => !motionOnly.has(key)));
}

vi.mock("react-i18next", () => ({
	useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@domains/activity-panel/components/ActivityPanel", () => ({
	ActivityPanel: () => null,
	CurrentScenarioActivityPanel: () => null,
}));

vi.mock("@shared/workspace/active-session-runtime", () => ({
	useActiveSessionRuntimeIds: () => [],
}));
const slot = vi.hoisted(() => ({ width: 800 }));

vi.mock("@shared/workspace/activity-workspace", () => ({
	createActivityWorkspace: () => ({}),
}));

vi.mock("../input-bar/DefaultInputBarConnector", () => ({
	DefaultInputBarConnector: ({ toolbarLeading }: { toolbarLeading?: ReactNode }) => (
		<div data-testid="input-bar">{toolbarLeading}</div>
	),
}));

vi.mock("./NewSessionHero", () => ({
	NewSessionHero: () => null,
}));

vi.mock("./NewSessionContextBlock", () => ({ NewSessionContextBlock: () => null }));

vi.mock("./NewSessionOptionsRow", () => ({
	NewSessionOptionsRow: () => <div data-testid="options-row" />,
}));

vi.mock("./project-selector/NewSessionProjectSelector", () => ({
	NewSessionProjectSelector: () => null,
}));

vi.mock("./useSlotWidth", () => ({
	useSlotWidth: () => ({ ref: { current: null }, width: slot.width }),
}));

vi.mock("./worktree/NewSessionWorktreeSelector", () => ({
	NewSessionWorktreeSelector: ({ projectCwd, placement }: { projectCwd: string; placement?: string }) => (
		<span data-testid="worktree-selector" data-placement={placement}>
			{projectCwd}
		</span>
	),
}));

// 纹理自身画什么由 NewSessionBackground.test.tsx 负责；这里只复刻「选『无』就什么都不画」。
vi.mock("./NewSessionBackground", () => ({
	NewSessionBackground: () =>
		window.localStorage.getItem("centfox-new-session-texture") === "none" ? null : (
			<div data-testid="texture-layer" />
		),
}));

const TEXTURE_KEY = "centfox-new-session-texture";
const CHAT_BACKGROUND_KEY = "centfox-chat-background";

interface RenderPageOverrides {
	covered?: boolean;
	docked?: boolean;
	wrapInputBar?: (inputBar: ReactNode) => ReactNode;
}

/**
 * atom 的初值在模块加载时就读走了 localStorage，所以每次都要先写值再重新 import；
 * 独立模式的 atom 也要在 resetModules 之后再写，setup 因此拿到重新 import 的模块。
 * 第一个参数既可传布局覆盖项，也可传分支选择器模型（带 projectCwd 即后者）。
 */
async function renderPage(
	worktreeOrOverrides: NewSessionWorktreeModel | RenderPageOverrides = {},
	store: ReturnType<typeof createStore> = createStore(),
	setup?: (atoms: typeof StandaloneActivityAtoms) => void,
) {
	const worktree = "projectCwd" in worktreeOrOverrides ? worktreeOrOverrides : undefined;
	const overrides: RenderPageOverrides = worktree ? {} : (worktreeOrOverrides as RenderPageOverrides);
	cleanup();
	vi.resetModules();
	if (setup) setup(await import("@shared/store/standalone-activity-atoms"));
	const { NewSessionPageView } = await import("./NewSessionPageView");
	return render(
		<Provider store={store}>
			<NewSessionPageView
				covered={overrides.covered}
				docked={overrides.docked}
				wrapInputBar={overrides.wrapInputBar}
				activityPanelCwd={null}
				activityPanelScenario="conversation"
				avatarAutoplay={false}
				commandPanelExpanded={false}
				commandPanelShift={false}
				cwd="/repo"
				greetingTitle="Hi"
				isShort={false}
				mounted
				onAbort={async () => undefined}
				onCommandPanelExpandedChange={() => undefined}
				onSelectPendingProject={() => undefined}
				onSelectProject={() => undefined}
				onSend={async () => undefined}
				onStartGoal={async () => null}
				preparingProject={false}
				projectOptions={[]}
				projectSelection={null}
				projectTakenNames={[]}
				contextBlock={{ contexts: [], renderContext: () => null } as unknown as NewSessionContextBlockModel}
				subtitle="hello"
				worktree={worktree}
			/>
		</Provider>,
	);
}

async function renderBackgroundSlot() {
	const { container } = await renderPage();
	const slot = container.querySelector('[data-testid="background-slot"]');
	if (!slot) throw new Error("布局没有拿到背景槽");
	return slot;
}

beforeEach(() => {
	window.localStorage.clear();
});

describe("新会话页独立模式布局", () => {
	it("沉浸式顶栏下为独立模式舞台留出层级，主列内容不被页头遮挡", async () => {
		await renderPage();
		const column = document.querySelector<HTMLElement>("[data-new-session-column]");
		expect(column).not.toBeNull();
		expect(column?.className).toContain("[[data-header-overlay=true]_&]:-mt-11");
		expect(column?.className).toContain("[[data-header-overlay=true]_&]:pt-11");
		const row = column?.parentElement;
		expect(row?.className).toContain("[[data-header-overlay=true]_&]:pt-11");
		expect(column?.querySelector('[data-testid="layout-children"]')).not.toBeNull();
	}, 60_000);

	it("标签要了对话时只把输入框浮在独立模式舞台上", async () => {
		await renderPage({
			covered: true,
			docked: true,
			wrapInputBar: (inputBar) => <div data-testid="chat-dock">{inputBar}</div>,
		});
		const column = document.querySelector<HTMLElement>("[data-new-session-column]");
		expect(column?.className).toContain("z-20");
		expect(column?.className).not.toContain("invisible");
		expect(column?.getAttribute("inert")).toBeNull();
		expect(column?.querySelector('[data-testid="chat-dock"]')).not.toBeNull();
		expect(document.querySelector('[data-testid="background-slot"]')?.children).toHaveLength(0);
	}, 60_000);
});

afterEach(() => {
	vi.resetModules();
	vi.restoreAllMocks();
	slot.width = 800;
});

describe("新会话页背景", () => {
	it("聊天背景与纹理同时选上时，只铺纹理那一层", async () => {
		window.localStorage.setItem(CHAT_BACKGROUND_KEY, "doodle");
		window.localStorage.setItem(TEXTURE_KEY, "aurora");

		const slot = await renderBackgroundSlot();

		expect(slot.children).toHaveLength(1);
		expect(slot.firstElementChild?.getAttribute("data-testid")).toBe("texture-layer");
	}, 60_000);

	it("纹理选「无」时背景槽整块空着，不会退回去铺聊天背景", async () => {
		window.localStorage.setItem(CHAT_BACKGROUND_KEY, "aurora");
		window.localStorage.setItem(TEXTURE_KEY, "none");

		const slot = await renderBackgroundSlot();

		expect(slot.children).toHaveLength(0);
	}, 60_000);
});

const gitWorktree: NewSessionWorktreeModel = {
	projectCwd: "/repo",
	choice: { kind: "project" },
	onChange: vi.fn(),
	progressLabel: null,
	prepare: async () => undefined,
};

describe("NewSessionPageView 分支选择器位置", () => {
	it("把分支选择器交给输入框工具栏，选项行里不再出现它", async () => {
		await renderPage(gitWorktree);

		expect(screen.getByTestId("worktree-selector").textContent).toBe("/repo");
		expect(screen.getByTestId("input-bar").contains(screen.getByTestId("worktree-selector"))).toBe(true);
		expect(screen.getByTestId("options-row").contains(screen.getByTestId("worktree-selector"))).toBe(false);
		expect(screen.getByTestId("worktree-selector").dataset.placement).toBe("toolbar");
	});

	it("窄到项目选择器挪到输入框下方时，分支选择器也离开工具栏、跟着挪下去", async () => {
		slot.width = OPTIONS_ROW_STACK_WIDTH - 1;
		await renderPage(gitWorktree);

		const selector = screen.getByTestId("worktree-selector");
		expect(screen.getByTestId("input-bar").contains(selector)).toBe(false);
		expect(screen.getByTestId("options-row").contains(selector)).toBe(false);
		expect(selector.dataset.placement).toBe("row");
	});

	it("项目不支持 worktree 时不渲染分支选择器", async () => {
		await renderPage({ ...gitWorktree, projectCwd: null });

		expect(screen.queryByTestId("worktree-selector")).toBeNull();
	});
});

describe("NewSessionPageView 独立模式", () => {
	it("切到别的标签时本页只是藏起来，输入框仍挂载", async () => {
		const store = createStore();
		const scope = "new:/repo";
		await renderPage(gitWorktree, store, ({ standaloneActivityHostAtom, standaloneActivityByScopeAtom }) => {
			store.set(standaloneActivityHostAtom, { scope, workspaceId: "/repo", tabs: [{ key: "file", label: "File" }], offBar: [] });
			store.set(standaloneActivityByScopeAtom, new Map([[scope, { enabled: true, keys: ["file" as const], active: "file" as const }]]));
		});

		const column = screen.getByTestId("input-bar").closest("[data-new-session-column]");
		expect(column?.classList.contains("invisible")).toBe(true);
		expect(column?.hasAttribute("inert")).toBe(true);
	});
});
