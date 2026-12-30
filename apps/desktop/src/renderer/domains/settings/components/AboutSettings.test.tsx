// @vitest-environment jsdom
/**
 * 设置 → 关于：版本行与社区链接。
 *
 * 这条路径断在**适配层**——`UpdateCheckerAction` 要求文案与回调同时给才出按钮，
 * 宿主少转发一个回调，按钮就静默消失，看起来就像「这一版没有版本介绍」。
 * 用例从宿主适配层进入，断言「查看版本介绍 / 检查更新」都在、点了真的打开当前版本说明，
 * 以及关于页顶部的应用图标与三条外链入口（文档 / 反馈 / 下载）。
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { getDefaultStore, useAtomValue } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { updaterCurrentNotesDialogOpenAtom, updaterStateAtom } from "@shared/store/updater-atoms";
import { LAUNCH_TIPS_REPLAY_EVENT, type LaunchTipsDefinition } from "@domains/launch-tips";
import { SETUP_WIZARD_OPEN_EVENT } from "@shared/setup-wizard/storage";
import { AboutSettings } from "./AboutSettings";

const launchTips = vi.hoisted(() => ({ definitions: [] as LaunchTipsDefinition[] }));
vi.mock("@domains/launch-tips/definitions", () => ({ LAUNCH_TIPS: launchTips.definitions }));

vi.mock("react-i18next", () => ({
	useTranslation: () => ({
		// 只对下载文案插值 progress，其余 key 原样返回——这样能断言百分比真的透传了。
		t: (key: string, params?: Record<string, unknown>) =>
			key === "updaterDownloading" && params ? `downloading:${params.progress}` : key,
		i18n: { exists: () => true },
	}),
}));

const openExternal = vi.fn(async (_url: string) => undefined);
const writeText = vi.fn(async (_value: string) => undefined);
let appIconId = "monogram-m";
let appIconChanged: ((id: string) => void) | null = null;

function NotesProbe(): JSX.Element {
	const open = useAtomValue(updaterCurrentNotesDialogOpenAtom);
	return <span data-testid="notes-open">{open ? "open" : "closed"}</span>;
}

beforeEach(() => {
	launchTips.definitions.length = 0;
	openExternal.mockClear();
	writeText.mockClear();
	appIconId = "monogram-m";
	appIconChanged = null;
	Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
	(window as unknown as { centfox: unknown }).centfox = {
		shell: { openExternal },
		appIcon: {
			get: vi.fn(async () => appIconId),
			set: vi.fn(async (id: string) => {
				appIconId = id;
			}),
			onChanged: vi.fn((listener: (id: string) => void) => {
				appIconChanged = listener;
				return () => {
					appIconChanged = null;
				};
			}),
		},
		updater: {
			check: vi.fn(async () => undefined),
			download: vi.fn(async () => undefined),
			getCurrentReleaseNote: vi.fn(async () => "## 新增\n\n- x"),
			install: vi.fn(async () => undefined),
		},
	};
});

afterEach(cleanup);

describe("设置页「关于」", () => {
	it("版本行同时有「查看版本介绍」与「检查更新」，点前者打开当前版本说明", async () => {
		render(
			<>
				<AboutSettings />
				<NotesProbe />
			</>,
		);

		expect(screen.getByTestId("updater-check")).toBeTruthy();
		const notes = screen.getByTestId("updater-view-current");
		expect(screen.getByTestId("notes-open").textContent).toBe("closed");

		await act(async () => {
			fireEvent.click(notes);
		});
		expect(screen.getByTestId("notes-open").textContent).toBe("open");
	});

	it("下载中时「检查更新」按钮显示真实下载百分比，而不是恒为 0%", async () => {
		getDefaultStore().set(updaterStateAtom, { phase: "downloading", progress: 0.42, currentVersion: "1.0.0" });
		render(<AboutSettings />);

		const button = screen.getByTestId("updater-check");
		expect(button.textContent).toContain("downloading:42");
		expect(button.hasAttribute("disabled")).toBe(true);
	});

	it("下载中不显示详情卡片和行分隔线", () => {
		// 版本低于首组启动提示（0.1.15）：没有重播行时版本行下方不该留分隔线。
		getDefaultStore().set(updaterStateAtom, {
			phase: "downloading",
			progress: 0.42,
			currentVersion: "0.1.14",
			latestVersion: "0.1.15",
			releaseNote: "## 新增\n\n- 新功能 A",
		});
		render(<AboutSettings />);

		const row = screen.getByText("appVersion").closest(".relative");
		expect(row?.className ?? "").not.toContain("after:bg-border");
		expect(screen.queryByTestId("updater-detail")).toBeNull();
	});

	it("空闲时版本行下方不留分隔线，有可用更新时详情出现且分隔线回来", () => {
		// 同上：0.1.14 还没有启动提示重播行，空闲时版本行是该组最后一行。
		getDefaultStore().set(updaterStateAtom, { phase: "idle", currentVersion: "0.1.14" });
		const { unmount } = render(<AboutSettings />);

		// 行分隔线是 SettingRow 的伪元素类；详情为空时它不该被画出来。
		const idleRow = screen.getByText("appVersion").closest(".relative");
		expect(idleRow?.className ?? "").not.toContain("after:bg-border");
		expect(screen.queryByTestId("updater-detail")).toBeNull();
		unmount();

		getDefaultStore().set(updaterStateAtom, {
			phase: "available",
			currentVersion: "0.1.14",
			latestVersion: "0.1.15",
			releaseNote: "## 新增\n\n- 新功能 A",
		});
		render(<AboutSettings />);
		const availableRow = screen.getByText("appVersion").closest(".relative");
		expect(availableRow?.className ?? "").toContain("after:bg-border");
		const detail = screen.getByTestId("updater-detail");
		expect(detail.textContent).toContain("新功能 A");
		expect(detail.textContent).toContain("新增");
	});

	it("下载完成后检查更新按钮直接变成立即重启，不再显示重启卡片", async () => {
		getDefaultStore().set(updaterStateAtom, {
			phase: "ready",
			currentVersion: "0.6.48",
			latestVersion: "0.6.49",
			releaseNote: "## 新增\n\n- 新功能 A",
		});
		render(<AboutSettings />);

		const button = screen.getByTestId("updater-check");
		expect(button.textContent).toContain("updaterRestart");
		expect(screen.queryByTestId("updater-detail")).toBeNull();
		const row = screen.getByText("appVersion").closest(".relative");
		expect(row?.className ?? "").not.toContain("after:bg-border");

		await act(async () => {
			fireEvent.click(button);
		});
		const install = (window as unknown as { centfox: { updater: { install: ReturnType<typeof vi.fn> } } }).centfox
			.updater.install;
		expect(install).toHaveBeenCalledTimes(1);
	});

	it("顶部图标跟设置 → 外观里选的应用图标走，换图标后跟着换", async () => {
		appIconId = "coding";
		render(<AboutSettings />);

		// 图标 id 在主进程，首次渲染先是出厂图标，`appIcon.get()` 回来后才换成选中的那个。
		await waitFor(() => {
			const icon = screen.getByRole("img", { name: "Centfox" });
			expect(icon.querySelector("img")?.getAttribute("src")).toContain("coding");
		});

		// 外观页换图标时主进程广播新 id，关于页不用重开也要换。
		act(() => appIconChanged?.("router"));
		await waitFor(() => {
			expect(screen.getByRole("img", { name: "Centfox" }).querySelector("img")?.getAttribute("src")).toContain(
				"router",
			);
		});
	});

	it("应用图标按 80px 方框渲染，三条外链点了会交给系统浏览器", async () => {
		render(<AboutSettings />);

		const icon = screen.getByRole("img", { name: "Centfox" });
		// 宿主把图标包了一层带 aria-label 的 span；尺寸落在里面的 img 上。
		expect(icon.querySelector("img")?.className).toContain("size-20");

		for (const key of ["aboutGithubAction", "aboutIssuesAction", "aboutReleasesAction"]) {
			await act(async () => {
				fireEvent.click(screen.getByText(key));
			});
		}
		expect(openExternal).toHaveBeenCalledTimes(3);
		expect(openExternal.mock.calls.map(([url]) => url)).toEqual([
			"https://centfox.aicentos.com/docs",
			"mailto:aicentos.ai@gmail.com",
			"https://centfox.aicentos.com/download",
		]);
	});

	it("官网入口指向 Centfox，移除上游社群与个人联系方式", async () => {
		render(<AboutSettings />);

		fireEvent.click(screen.getByText("aboutWebsiteAction"));
		expect(openExternal).toHaveBeenCalledWith("https://centfox.aicentos.com");
		for (const key of ["aboutTwitterAction", "aboutEmailAction", "aboutQqAction"]) {
			expect(screen.queryByText(key)).toBeNull();
		}
		expect(writeText).not.toHaveBeenCalled();
	});
	it("没有启动提示时不显示重播入口", () => {
		getDefaultStore().set(updaterStateAtom, { phase: "idle", currentVersion: "0.1.15" });
		render(<AboutSettings />);
		expect(screen.queryByRole("button", { name: "aboutLaunchTipsReplay" })).toBeNull();
	});
	it("当前版本有启动提示时可以在关于页重播", async () => {
		launchTips.definitions.push({
			version: "0.1.15",
			level: "normal",
			slides: [{ id: "a", component: () => null }],
		});
		let replayRequests = 0;
		const listener = () => { replayRequests += 1; };
		window.addEventListener(LAUNCH_TIPS_REPLAY_EVENT, listener);
		getDefaultStore().set(updaterStateAtom, { phase: "idle", currentVersion: "0.1.15" });
		render(<AboutSettings />);
		fireEvent.click(screen.getByRole("button", { name: "aboutLaunchTipsReplay" }));
		window.removeEventListener(LAUNCH_TIPS_REPLAY_EVENT, listener);
		expect(replayRequests).toBe(1);
	});

	it("可以在关于页重新打开 App 引导", async () => {
		let opened = 0;
		const listener = () => {
			opened += 1;
		};
		window.addEventListener(SETUP_WIZARD_OPEN_EVENT, listener);
		await renderAbout();
		fireEvent.click(screen.getByRole("button", { name: settings.startAppGuideAction }));
		window.removeEventListener(SETUP_WIZARD_OPEN_EVENT, listener);
		expect(opened).toBe(1);
	});

	it("链接按官网、GitHub、贡献者、Discord、X、邮箱排列，各自打开对应地址", async () => {
		const { openExternal } = await renderAbout();
		const buttons = screen
			.getAllByRole("button")
			.filter((button) =>
				[
					settings.aboutWebsiteAction,
					settings.githubStarAction,
					settings.aboutContributorsAction,
					settings.aboutDiscordAction,
					settings.aboutXAction,
					settings.aboutEmailAction,
				].includes(button.textContent ?? ""),
			);
		for (const button of buttons) fireEvent.click(button);
		expect(openExternal.mock.calls.map(([url]) => url)).toEqual([
			"https://www.openvetta.com",
			"https://github.com/openvetta/open-vetta",
			"https://www.openvetta.com/contributors",
			"https://discord.gg/qGqkk22Vg9",
			"https://x.com/openvetta",
			"mailto:support@openvetta.com",
		]);
	});
});
