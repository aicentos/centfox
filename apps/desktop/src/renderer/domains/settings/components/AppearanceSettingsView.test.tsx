// @vitest-environment jsdom
/**
 * 外观设置页的「新会话页装饰」这块区域：装饰件与纹理收在同一块里，
 * 用户点纹理卡片能把选择交回模型，选中态跟着走。
 */
import { act, render, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { AppIconChoice } from "@/shared/app-icon";
import { useChatBackground } from "@shared/hooks/useChatBackground";
import { CHAT_BACKGROUND_STORAGE_KEY } from "@shared/theme/chat-background";
import { THEMES } from "@shared/theme/themes";
import { defaultSessionLayoutAtom } from "@shared/store/standalone-activity-atoms";
import { applyInitialUserBubbleAppearance, USER_BUBBLE_PALETTE } from "@shared/theme/user-bubble-appearance";
import { createStore, Provider } from "jotai";
import { useState } from "react";
import type { AppearanceSettingsModel } from "./useAppearanceSettingsModel";

const { renderMarioPreview } = vi.hoisted(() => ({ renderMarioPreview: vi.fn() }));

vi.mock("@shared/components/mario/PixelMarioBlocks", () => ({
	PixelMarioBlocks: () => {
		renderMarioPreview();
		return <div data-testid="mario-preview" />;
	},
}));

vi.mock("react-i18next", () => ({
	useTranslation: () => ({ t: (key: string) => key, i18n: { exists: () => true } }),
}));

// 字体改了用下拉收纳：把 MotionSelect 换成原生 select，就能用真实的选择路径去驱动它。
vi.mock("@centfox-org/theme-ui/settings", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@centfox-org/theme-ui/settings")>();
	return {
		...actual,
		MotionSelect: ({
			value,
			onValueChange,
			options,
			"aria-label": ariaLabel,
		}: {
			value: string;
			onValueChange: (next: string) => void;
			options: readonly { value: string; label: React.ReactNode }[];
			"aria-label"?: string;
		}) => (
			<select aria-label={ariaLabel} value={value} onChange={(event) => onValueChange(event.currentTarget.value)}>
				{options.map((option) => (
					<option key={option.value} value={option.value}>
						{typeof option.label === "string" ? option.label : option.value}
					</option>
				))}
			</select>
		),
	};
});

// jsdom 没有 ResizeObserver，界面大小气泡的尖角定位要用。
vi.stubGlobal(
	"ResizeObserver",
	class {
		observe() {}
		unobserve() {}
		disconnect() {}
	},
);

const { AppearanceSettingsView } = await import("./AppearanceSettingsView.js");

function model(
	overrides: Partial<Omit<AppearanceSettingsModel, "actions">> & {
		actions?: Partial<AppearanceSettingsModel["actions"]>;
	} = {},
): AppearanceSettingsModel {
	return {
		actions: Object.assign(
			{
				changeLanguage: vi.fn(),
				changeMode: vi.fn(),
				changeThemeName: vi.fn(),
				selectUiTheme: vi.fn(),
				setOrnament: vi.fn(),
				setTexture: vi.fn(),
				setCursor: vi.fn(),
				setAppIcon: vi.fn(),
				setFont: vi.fn(),
				setUiZoom: vi.fn(),
				resetUiZoom: vi.fn(),
				setGithubStarVisible: vi.fn(),
				restoreThemePairing: vi.fn(),
			},
			overrides.actions,
		),
		activeUiThemeId: "default",
		labels: {
			colorThemes: { close: "关闭主题", description: "点一下即可换上", viewMore: "查看更多" },
			themePairing: { intact: "已跟随主题", changed: "已单独改过", restore: "恢复默认搭配" },
			newSessionDecorHint: "newSessionDecorHint",
			newSessionDecorTitle: "新会话页装饰",
			ornamentHint: "ornamentHint",
			sections: {
				appIcon: "应用图标",
				language: "语言",
				mode: "外观模式",
				font: "字体",
				ornament: "装饰件",
				texture: "纹理",
				cursor: "鼠标指针",
				chatBackground: "聊天背景",
				theme: "主题颜色",
				uiTheme: "界面主题",
				uiZoom: "界面大小",
			},
			textureHint: "textureHint",
			cursorHint: "cursorHint",
			chatBackgroundHint: "chatBackgroundHint",
			githubStarPrompt: "githubStarPrompt",
			githubStarPromptHint: "githubStarPromptHint",
			title: "外观",
			uiZoomSliderLabel: "界面大小",
			uiZoomReset: "恢复默认大小",
		},
		language: "system",
		languages: [],
		mode: "dark",
		modeOptions: [],
		narrow: true,
		appIconGroups: [
			{
				id: "classic",
				label: "经典",
				options: [{ active: true, id: "monogram-m", label: "默认", preview: "monogram-m.png" }],
			},
			{
				id: "animals",
				label: "动物",
				options: [{ active: false, id: "router", label: "路由", preview: "router.png" }],
			},
			{
				id: "pixel",
				label: "像素",
				options: [{ active: false, id: "coding", label: "编程", preview: "coding.png" }],
			},
		],
		ornamentId: "none",
		ornamentOptions: [{ active: true, hint: "ornamentNoneHint", id: "none", label: "无" }],
		showUiTheme: false,
		githubStarVisible: true,
		textureId: "grid",
		textureOptions: [
			{ active: false, hint: "textureNoneHint", id: "none", label: "无" },
			{ active: true, hint: "textureGridHint", id: "grid", label: "网格" },
		],
		cursorStyle: "default",
		cursorOptions: [
			{ active: true, hint: "cursorDefaultHint", id: "default", label: "默认指针" },
			{ active: false, hint: "cursorStoatHint", id: "stoat", label: "小狐狸", preview: "stoat.png" },
		],
		chatBackgroundId: "none",
		chatBackgroundOptions: [
			{ active: true, hint: "chatBackgroundNoneHint", id: "none", label: "无" },
			{ active: false, hint: "chatBackgroundDoodleHint", id: "doodle", label: "涂鸦" },
		],
		themeName: "default",
		themePairing: null,
		themes: [],
		uiThemes: [],
		uiZoom: { factor: 1, stepIndex: 2, steps: [0.75, 0.9, 1, 1.1, 1.25, 1.5], default: 1 },
		font: "system",
		fontOptions: [
			{ active: true, hint: "uiFontSystemHint", id: "system", label: "系统默认" },
			{ active: false, hint: "uiFontSerifHint", id: "serif", label: "衷线" },
		],
		...overrides,
	};
}

function AppearanceWithChatBackground() {
	const { background, setBackground } = useChatBackground();
	return <AppearanceSettingsView model={model({ chatBackgroundId: background.id, actions: { setChatBackground: setBackground } })} />;
}

function AppearanceWithAppIcon() {
	const [iconId, setIconId] = useState<AppIconChoice>("default");
	const base = model();
	return (
		<AppearanceSettingsView
			model={{
				...base,
				actions: { ...base.actions, setAppIcon: setIconId },
				appIconGroups: base.appIconGroups.map((group) => ({ ...group, options: group.options.map((option) => ({ ...option, active: option.id === iconId })) })),
			}}
		/>
	);
}

function AppearanceWithTheme({ themes = THEMES }: { themes?: AppearanceSettingsModel["themes"] }) {
	const [themeName, setThemeName] = useState(themes[0]?.id ?? "default");
	return <AppearanceSettingsView model={model({ themeName, themes, actions: { changeThemeName: setThemeName } })} />;
}

/** 名字取「配色 1」起，按顺序排。 */
function manyThemes(count: number): AppearanceSettingsModel["themes"] {
	const [base] = THEMES;
	if (!base) throw new Error("no built-in theme");
	return Array.from({ length: count }, (_, index) => ({ ...base, id: `t${index + 1}`, label: `配色 ${index + 1}` }));
}

describe("AppearanceSettingsView 的主题颜色区域", () => {
	it("点另一款主题颜色后，选中态移到那一款，原来那款取消选中", async () => {
		const [current, next] = THEMES;
		const view = render(<AppearanceWithTheme />);
		expect(view.getByRole("button", { name: current?.label, pressed: true })).toBeTruthy();

		await userEvent.click(view.getByRole("button", { name: next?.label, pressed: false }));

		expect(view.getByRole("button", { name: next?.label, pressed: true })).toBeTruthy();
		expect(view.getByRole("button", { name: current?.label, pressed: false })).toBeTruthy();
	});

	const themeNames = (root: HTMLElement) =>
		within(root)
			.getAllByRole("button", { name: /^配色/ })
			.map((button) => button.textContent);

	it("在主题舞台里点卡片之间的空白会关闭舞台", async () => {
		const user = userEvent.setup();
		const view = render(<AppearanceWithTheme themes={manyThemes(10)} />);
		await user.click(view.getByRole("button", { name: "查看更多" }));

		await user.click(within(view.getByRole("dialog")).getByRole("button", { name: "配色 10" }).parentElement as HTMLElement);
		expect(view.queryByRole("dialog")).toBeNull();
	});

	it("九款以内全部平铺，没有「查看更多」", () => {
		const view = render(<AppearanceWithTheme themes={manyThemes(9)} />);

		expect(themeNames(view.container)).toHaveLength(9);
		expect(view.queryByRole("button", { name: "查看更多" })).toBeNull();
	});

	it("满十款时第九格变成「查看更多」，在舞台里选中的主题回到设置页仍看得见", async () => {
		const user = userEvent.setup();
		const view = render(<AppearanceWithTheme themes={manyThemes(10)} />);
		expect(themeNames(view.container)).toEqual([1, 2, 3, 4, 5, 6, 7, 8].map((n) => `配色 ${n}`));

		await user.click(view.getByRole("button", { name: "查看更多" }));
		const stage = view.getByRole("dialog");
		expect(themeNames(stage)).toHaveLength(10);

		await user.click(within(stage).getByRole("button", { name: "配色 10" }));
		// 选完不关，可以接着换。
		expect(within(stage).getByRole("button", { name: "配色 10", pressed: true })).toBeTruthy();

		await user.click(within(stage).getByRole("button", { name: "关闭主题" }));
		expect(view.queryByRole("dialog")).toBeNull();
		expect(themeNames(view.container)).toEqual([1, 2, 3, 4, 5, 6, 7, 10].map((n) => `配色 ${n}`));
		expect(view.getByRole("button", { name: "配色 10", pressed: true })).toBeTruthy();
	});
});

describe("AppearanceSettingsView 的聊天外观区域", () => {
	it("预览聊天背景，独立切换气泡形状、颜色和字重并恢复气泡偏好", async () => {
		const root = document.documentElement;
		const user = userEvent.setup();
		const openSettings = () => render(<Provider store={createStore()}><AppearanceWithChatBackground /></Provider>);
		applyInitialUserBubbleAppearance();
		try {
			const settings = openSettings();
			const shape = settings.getByRole("combobox", { name: "userBubbleShape" });
			const colorGroup = () => settings.getByRole("radiogroup", { name: "userBubbleColor" });
			const preview = settings.getByText("userBubblePreview");
			expect(preview.closest('[data-message-visual="outgoingbubble"]')).not.toBeNull();
			const section = preview.closest('[data-setting-section-id="appearance-chat-background"]');
			expect(settings.getByRole("heading", { name: "section_appearance-chat-background" })).toBeTruthy();
			// 选了涂鸦时预览里就有那层纹路。
			await user.click(settings.getByRole("button", { name: "chatAppearanceBackground" }));
			await user.click(settings.getByTitle("chatBackgroundDoodleHint"));
			await user.keyboard("{Escape}");
			expect(section?.querySelector("svg pattern")).not.toBeNull();
			await user.click(settings.getByRole("button", { name: "chatAppearanceBackground" }));
			await user.click(settings.getByRole("button", { name: "无" }));
			await user.keyboard("{Escape}");
			expect(section?.querySelector("svg pattern")).toBeNull();
			expect(localStorage.getItem(CHAT_BACKGROUND_STORAGE_KEY)).toBe("none");
			expect(root.dataset.userBubbleShape).toBe("default");
			expect(root.style.getPropertyValue("--user-bubble-bg")).toBe("");

			await user.selectOptions(settings.getByRole("combobox", { name: "userBubbleShape" }), "chat");
			expect(root.dataset.userBubbleShape).toBe("chat");
			// 气泡颜色是一排色点：默认（跟随主题）在最前，选中的那枚标出 aria-checked。
			expect(colorGroup()).toBeTruthy();
			expect(settings.getByRole("radio", { name: "userBubbleColors.default" }).getAttribute("aria-checked")).toBe("true");

			await user.click(settings.getByRole("radio", { name: "userBubbleColors.yellow" }));
			expect(root.dataset.userBubbleShape).toBe("chat");
			expect(root.style.getPropertyValue("--user-bubble-bg")).toBe(USER_BUBBLE_PALETTE.yellow.background);
			expect(root.style.getPropertyValue("--user-bubble-fg")).toBe(USER_BUBBLE_PALETTE.yellow.foreground);
			await user.selectOptions(settings.getByRole("combobox", { name: "userBubbleWeight" }), "semibold");
			expect(root.dataset.userBubbleWeight).toBe("semibold");
			settings.unmount();

			delete root.dataset.userBubbleShape;
			delete root.dataset.userBubbleWeight;
			root.style.removeProperty("--user-bubble-bg");
			applyInitialUserBubbleAppearance();
			const reopened = openSettings();
			expect(reopened.getByRole("combobox", { name: "userBubbleWeight" }).textContent).toContain("userBubbleWeights.semibold");
			expect(root.dataset.userBubbleWeight).toBe("semibold");
			expect(reopened.getByRole("combobox", { name: "userBubbleShape" }).textContent).toContain("userBubbleShapes.chat");
			expect(reopened.getByRole("radio", { name: "userBubbleColors.yellow" }).getAttribute("aria-checked")).toBe("true");
			expect(root.dataset.userBubbleShape).toBe("chat");
			expect(root.style.getPropertyValue("--user-bubble-bg")).toBe(USER_BUBBLE_PALETTE.yellow.background);

			await user.selectOptions(reopened.getByRole("combobox", { name: "userBubbleShape" }), "default");
			expect(root.dataset.userBubbleShape).toBe("default");
			expect(root.dataset.userBubbleColor).toBe("yellow");
			await user.click(reopened.getByRole("radio", { name: "userBubbleColors.default" }));
			expect(root.dataset.userBubbleColor).toBe("default");
			expect(root.style.getPropertyValue("--user-bubble-bg")).toBe("");
			expect(root.style.getPropertyValue("--user-bubble-fg")).toBe("");
			expect(root.dataset.userBubbleWeight).toBe("semibold");
		} finally {
			localStorage.removeItem(CHAT_BACKGROUND_STORAGE_KEY);
			localStorage.removeItem("centfox-user-bubble-appearance");
			applyInitialUserBubbleAppearance();
		}
	});

	it("气泡颜色可以自定义：挑完颜色后气泡变量、选中态与持久化都跟着走", async () => {
		const root = document.documentElement;
		const user = userEvent.setup();
		applyInitialUserBubbleAppearance();
		try {
			const settings = render(<Provider store={createStore()}><AppearanceWithChatBackground /></Provider>);

			await user.click(settings.getByRole("radio", { name: "userBubbleColorCustom" }));
			const input = await settings.findByRole("textbox", { name: "userBubbleColorValueInput" });
			await user.clear(input);
			await user.type(input, "#8ec5ff{Enter}");

			// 亮底黑字：自选色要自己决定前景，否则浅色气泡上的白字看不清。
			expect(root.dataset.userBubbleColor).toBe("#8ec5ff");
			expect(root.style.getPropertyValue("--user-bubble-bg")).toBe("#8ec5ff");
			expect(root.style.getPropertyValue("--user-bubble-fg")).toBe("#1d1d1f");
			const saved = JSON.parse(localStorage.getItem("centfox-user-bubble-appearance") ?? "null") as { color?: string } | null;
			expect(saved?.color).toBe("#8ec5ff");
			settings.unmount();

			delete root.dataset.userBubbleColor;
			root.style.removeProperty("--user-bubble-bg");
			root.style.removeProperty("--user-bubble-fg");
			applyInitialUserBubbleAppearance();
			const reopened = render(<Provider store={createStore()}><AppearanceWithChatBackground /></Provider>);
			expect(reopened.getByRole("radio", { name: "userBubbleColorCustom" }).getAttribute("aria-checked")).toBe("true");
			expect(reopened.getByRole("radio", { name: "userBubbleColors.yellow" }).getAttribute("aria-checked")).toBe("false");
			expect(root.style.getPropertyValue("--user-bubble-bg")).toBe("#8ec5ff");
		} finally {
			localStorage.removeItem("centfox-user-bubble-appearance");
			applyInitialUserBubbleAppearance();
		}
	});
});

describe("AppearanceSettingsView 的新会话页装饰区域", () => {
	// 整页渲染要挂载主题、字体与装饰预览；CI 上并发跑时 5s 默认值会偶发不够。
	const RENDER_TIMEOUT = 20_000;

	it("在纹理舞台里点卡片之间的空白会关闭舞台", async () => {
		const view = render(<AppearanceSettingsView model={model()} />);
		await userEvent.click(view.getByRole("button", { name: "纹理" }));

		await userEvent.click((await view.findByTitle("textureNoneHint")).parentElement as HTMLElement);
		expect(view.queryByRole("dialog")).toBeNull();
	});

	it("图标按风格分组：打开时停在当前图标那组，可切到另一组", async () => {
		const view = render(<AppearanceSettingsView model={model()} />);

		// 当前选的是「默认」（经典组），打开后只看得到经典组那几个。
		await userEvent.click(view.getByRole("button", { name: "默认" }));
		expect(view.getByTitle("默认")).toBeTruthy();
		expect(view.queryByTitle("编程")).toBeNull();

		// 分段器切到像素组后，网格换成场景图标，两组不会同时出现。
		await userEvent.click(view.getByRole("button", { name: "像素" }));
		expect(view.getByTitle("编程")).toBeTruthy();
		expect(view.queryByTitle("默认")).toBeNull();
	}, RENDER_TIMEOUT);

	it("当前图标在动物组时，打开就停在动物组", async () => {
		const view = render(
			<AppearanceSettingsView
				model={model({
					appIconGroups: [
						{
							id: "classic",
							label: "经典",
							options: [{ active: false, id: "monogram-m", label: "默认", preview: "monogram-m.png" }],
						},
						{
							id: "animals",
							label: "动物",
							options: [{ active: true, id: "router", label: "路由", preview: "router.png" }],
						},
						{
							id: "pixel",
							label: "像素",
							options: [{ active: false, id: "coding", label: "编程", preview: "coding.png" }],
						},
					],
				})}
			/>,
		);

		await userEvent.click(view.getByRole("button", { name: "路由" }));
		expect(view.getByTitle("路由")).toBeTruthy();
		expect(view.queryByTitle("默认")).toBeNull();
	}, RENDER_TIMEOUT);

	it("装饰件、纹理与鼠标指针收在同一张卡片里，不与其它分区混排", () => {
		const view = render(<AppearanceSettingsView model={model()} />);

		// 断言分组关系本身（谁归在这条标题之下），不锁具体的盒子。
		expect(view.getByRole("heading", { name: "新会话页装饰" })).toBeTruthy();
		expect(view.getByText("newSessionDecorHint")).toBeTruthy();
		expect(view.getByRole("button", { name: "装饰件" })).toBeTruthy();
		expect(view.getByRole("button", { name: "纹理" })).toBeTruthy();
		expect(view.getByRole("button", { name: "鼠标指针" })).toBeTruthy();
		// 选项列表收在舞台里，默认不占版面。
		expect(view.queryByTitle("textureGridHint")).toBeNull();
	}, RENDER_TIMEOUT);

	it("点「无」把纹理选择交回模型", async () => {
		const setTexture = vi.fn();
		const view = render(<AppearanceSettingsView model={model({ actions: { setTexture } })} />);

		await userEvent.click(view.getByRole("button", { name: "纹理" }));
		// 装饰件那组里也有一个「无」，打开纹理的舞台后只会有纹理那几个卡片。
		await userEvent.click(view.getByTitle("textureNoneHint"));

		expect(setTexture).toHaveBeenCalledWith("none");
		// 选完舞台不关，方便接着比；点右上角关闭键才离开。
		await userEvent.click(
			within(view.getByRole("dialog", { name: "纹理" })).getByRole("button", { name: "关闭主题" }),
		);
		expect(view.queryByRole("dialog")).toBeNull();
	}, RENDER_TIMEOUT);

	it("点开装饰件舞台选另一款，选完舞台不关，Esc 可关", async () => {
		const setOrnament = vi.fn();
		const view = render(
			<AppearanceSettingsView
				model={model({
					actions: { setOrnament },
					ornamentOptions: [
						{ active: true, hint: "ornamentNoneHint", id: "none", label: "无" },
						{ active: false, hint: "ornamentViviHint", id: "vivi", label: "MaoMao" },
					],
				})}
			/>,
		);

		await userEvent.click(view.getByRole("button", { name: "装饰件" }));
		await userEvent.click(within(view.getByRole("dialog", { name: "装饰件" })).getByTitle("ornamentViviHint"));

		expect(setOrnament).toHaveBeenCalledWith("vivi");
		expect(view.getByRole("dialog", { name: "装饰件" })).toBeTruthy();
		await userEvent.keyboard("{Escape}");
		expect(view.queryByRole("dialog")).toBeNull();
	}, RENDER_TIMEOUT);

	it("当前铺着的那档带选中态，另一档没有", async () => {
		const view = render(<AppearanceSettingsView model={model()} />);

		await userEvent.click(view.getByRole("button", { name: "纹理" }));
		const grid = view.getByTitle("textureGridHint");
		const none = view.getByTitle("textureNoneHint");

		expect(grid.getAttribute("aria-pressed")).toBe("true");
		expect(none.getAttribute("aria-pressed")).toBe("false");
		expect(none.parentElement?.hasAttribute("data-stage-backdrop")).toBe(true);
	}, RENDER_TIMEOUT);

	it("鼠标指针排在纹理下方，选「小狐狸」把样式交回模型", async () => {
		const setCursor = vi.fn();
		const view = render(<AppearanceSettingsView model={model({ actions: { setCursor } })} />);

		const cursorRow = view.container.querySelector('[data-setting-section-id="appearance-cursor"]') as HTMLElement;
		expect(cursorRow).not.toBeNull();
		// 入口在纹理之后：用户从「新会话页装饰」这一块往下就能找到。
		const textureRow = view.container.querySelector('[data-setting-section-id="appearance-texture"]') as HTMLElement;
		expect(textureRow.compareDocumentPosition(cursorRow) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

		await userEvent.click(within(cursorRow).getByRole("button", { name: "鼠标指针" }));
		// popover 走 portal，选项不在行内；按标题找卡片。
		await userEvent.click(view.getByTitle("cursorStoatHint"));

		expect(setCursor).toHaveBeenCalledWith("stoat");
	}, RENDER_TIMEOUT);

	it("下载按钮预览排在新会话页装饰下方", () => {
		const view = render(<AppearanceSettingsView model={model()} />);
		const decor = view.container.querySelector(
			'[data-setting-section-highlight-target="appearance-ornament"]',
		) as HTMLElement;
		const download = view.container.querySelector(
			'[data-setting-section-highlight-target="appearance-download-button"]',
		) as HTMLElement;
		expect(decor).not.toBeNull();
		expect(download).not.toBeNull();
		expect(decor.compareDocumentPosition(download) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	}, RENDER_TIMEOUT);

	it("切换外观模式时不会重新渲染无关的装饰预览", async () => {
		const initial = model({
			ornamentId: "mario",
			ornamentOptions: [{ active: true, hint: "marioHint", id: "mario", label: "马里奥" }],
			chatBackgroundId: "none",
		chatBackgroundOptions: [{ active: true, hint: "chatBackgroundNoneHint", id: "none", label: "无" }],
		});
		renderMarioPreview.mockClear();
		const view = render(<AppearanceSettingsView model={initial} />);

		await userEvent.click(view.getByRole("button", { name: "装饰件" }));
		expect(renderMarioPreview).toHaveBeenCalledTimes(1);

		view.rerender(<AppearanceSettingsView model={{ ...initial, mode: "light" }} />);

		expect(renderMarioPreview).toHaveBeenCalledTimes(1);
	}, RENDER_TIMEOUT);
});

describe("AppearanceSettingsView 的界面主题卡片", () => {
	const RENDER_TIMEOUT = 20_000;

	it("用主题调色板画预览，未安装的主题显示锁图标而不是任何截图", () => {
		const view = render(
			<AppearanceSettingsView
				model={model({
					showUiTheme: true,
					uiThemes: [
						{
							active: true,
							disabled: false,
							hint: "uiThemeDefaultHint",
							id: "default",
							label: "默认主题",
							palette: {
								background: "rgb(1, 2, 3)",
								foreground: "rgb(9, 9, 9)",
								card: "rgb(4, 5, 6)",
								mutedForeground: "rgb(120, 120, 120)",
								border: "rgb(70, 70, 70)",
								primary: "rgb(10, 20, 30)",
								accent: "rgb(40, 50, 60)",
									ring: "rgb(80, 90, 100)",
								},
								unavailable: false,
						},
						{
							active: false,
							disabled: true,
							hint: "uiThemeUnavailable",
							id: "xianxia",
							label: "仙侠主题",
							unavailable: true,
						},
					],
				})}
			/>,
		);

		const defaultCard = view.getByRole("button", { name: /默认主题/ });
		// 预览是一块用主题色染过的迷你窗口，不是图片。
		expect(defaultCard.querySelector("img")).toBeNull();
		expect(defaultCard.querySelector('[style*="background-color"]')).not.toBeNull();

		const unavailableCard = view.getByRole("button", { name: /仙侠主题/ });
		expect(unavailableCard.querySelector("img")).toBeNull();
		expect(unavailableCard.querySelector('[class*="mdi--lock"]')).not.toBeNull();
	}, RENDER_TIMEOUT);
});

describe("AppearanceSettingsView 的字体区域", () => {
	it("字体只占一行，选定后界面与代码一起换", async () => {
		const setFont = vi.fn();
		const view = render(<AppearanceSettingsView model={model({ actions: { setFont } })} />);

		const global = view.container.querySelector('[data-font-role="global"]') as HTMLElement;
		expect(global).not.toBeNull();
		// 字体与语言 / 外观模式 / 界面大小 / 应用图标同处一张圆角卡片，且是最后一行（不再自带标题与说明）。
		const card = global.closest("[data-setting-section-highlight-target]");
		expect(card?.getAttribute("data-setting-section-highlight-target")).toBe("appearance-language");
		expect(card?.querySelector('[data-setting-section-id="appearance-app-icon"]')).not.toBeNull();
		expect(view.queryByRole("heading", { name: "字体" })).toBeNull();
		// 旧的「界面 / 代码 / 消息正文」三行都不该再出现。
		for (const role of ["ui", "code", "content"]) {
			expect(view.container.querySelector(`[data-font-role="${role}"]`)).toBeNull();
		}

		expect((within(global).getByRole("combobox") as HTMLSelectElement).value).toBe("system");
		await userEvent.selectOptions(within(global).getByRole("combobox"), "serif");
		expect(setFont).toHaveBeenCalledWith("serif");
	}, 20_000);
});

describe("默认会话布局", () => {
	it("选独立模式后成为默认并写入设置", async () => {
		const { createStore, Provider } = await import("jotai");
		const { defaultSessionLayoutAtom } = await import("@shared/store/standalone-activity-atoms");
		const store = createStore();
		const view = render(
			<Provider store={store}>
				<AppearanceSettingsView model={model()} />
			</Provider>,
		);
		const select = view.container.querySelector(
			'select[aria-label="section_appearance-session-layout"]',
		) as HTMLSelectElement;
		expect(select).not.toBeNull();
		expect(select.value).toBe("split");
		await userEvent.selectOptions(select, "standalone");
		expect(store.get(defaultSessionLayoutAtom)).toBe("standalone");
	}, 20_000);
});


describe("默认会话布局", () => {
	it("选独立模式后成为默认", async () => {
		const store = createStore();
		const view = render(
			<Provider store={store}>
				<AppearanceSettingsView model={model()} />
			</Provider>,
		);
		await userEvent.click(view.getByRole("button", { name: "section_appearance-session-layout" }));
		await userEvent.click(await within(document.body).findByRole("menuitemradio", { name: "sessionLayouts.standalone" }));
		expect(store.get(defaultSessionLayoutAtom)).toBe("standalone");
	});
});
