// @vitest-environment jsdom

import { ActivityPanelContextProvider } from "@domains/activity-panel/registry/context";
import { useBrowserPanelModel } from "@domains/activity-panel/hooks/useBrowserPanelModel";
import { useRendererMarkdownModel } from "@shared/hooks/useRendererMarkdownModel";
import {
	activityPanelOpenAtom,
	activityPanelTabByProjectAtom,
	browserUrlByWorkspaceAtom,
} from "@shared/store/atoms";
import { formatSshProjectUri } from "@centfox/ssh-transport/project-uri";
import { createActivityWorkspace } from "@shared/workspace/activity-workspace";
import { toastsAtom } from "@shared/store/toast-atoms";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore, getDefaultStore, Provider } from "jotai";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RendererMarkdownContent } from "./RendererMarkdownContent";
import { RendererMarkdownScope } from "./RendererMarkdownScope";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

afterEach(cleanup);

const cases = [
	createActivityWorkspace("C:/projects/centfox", "C:/projects/centfox"),
	createActivityWorkspace("agent-team:delivery", "C:/projects/centfox"),
	createActivityWorkspace("conversation:no-project", null),
] as const;

describe("Markdown browser links", () => {
	it.each(cases)("opens an HTTP link in activity workspace $id", (workspace) => {
		const store = createStore();
		function MarkdownLink(): JSX.Element {
			const model = useRendererMarkdownModel(workspace.cwd, true, workspace.id);
			return (
				<RendererMarkdownScope value={model}>
					<RendererMarkdownContent
						text="**访问地址**：[http://localhost:3000](http://localhost:3000)"
					/>
				</RendererMarkdownScope>
			);
		}
		function BrowserTarget(): JSX.Element {
			const model = useBrowserPanelModel();
			return <output data-testid="browser-target">{`${model.workspaceId}:${model.hasPage}`}</output>;
		}

		render(
			<Provider store={store}>
				<ActivityPanelContextProvider value={{ workspace, knowledgeHistory: false }}>
					<MarkdownLink />
					<BrowserTarget />
				</ActivityPanelContextProvider>
			</Provider>,
		);

		fireEvent.click(screen.getByRole("link", { name: "http://localhost:3000" }));

		expect(store.get(browserUrlByWorkspaceAtom).get(workspace.id)).toBe("http://localhost:3000");
		expect(store.get(activityPanelTabByProjectAtom).get(workspace.id)).toBe("browser");
		expect(store.get(activityPanelOpenAtom)).toBe(true);
		expect(screen.getByTestId("browser-target").textContent).toBe(`${workspace.id}:true`);
	});

	it("sends a mailto link to the system instead of the built-in browser", () => {
		const workspace = cases[0];
		const store = createStore();
		const openExternal = vi.fn(async () => undefined);
		vi.stubGlobal("centfox", { shell: { openExternal } });

		function MarkdownMail(): JSX.Element {
			const model = useRendererMarkdownModel(workspace.cwd, true, workspace.id);
			return (
				<RendererMarkdownScope value={model}>
					<RendererMarkdownContent text="写信：[mail me](mailto:someone@example.com)" />
				</RendererMarkdownScope>
			);
		}

		render(
			<Provider store={store}>
				<ActivityPanelContextProvider value={{ workspace, knowledgeHistory: false }}>
					<MarkdownMail />
				</ActivityPanelContextProvider>
			</Provider>,
		);

		fireEvent.click(screen.getByRole("link", { name: "mail me" }));

		expect(openExternal).toHaveBeenCalledWith("mailto:someone@example.com");
		expect(store.get(activityPanelOpenAtom)).toBe(false);
		vi.unstubAllGlobals();
	});
});

describe("Markdown file links", () => {
	function renderFileLink(cwd: string): void {
		function MarkdownFile(): JSX.Element {
			const model = useRendererMarkdownModel(cwd);
			return (
				<RendererMarkdownScope value={model}>
					<RendererMarkdownContent text="交付物：[showcase.tsx](src/showcase.tsx)" />
				</RendererMarkdownScope>
			);
		}
		render(
			<Provider store={createStore()}>
				<MarkdownFile />
			</Provider>,
		);
	}

	function stubDesktop(exists: boolean): { revealedPaths: string[] } {
		const revealedPaths: string[] = [];
		vi.stubGlobal("centfox", {
			// 与主进程一致：项目外的路径不允许 stat，定位文件不能依赖它。
			fs: { stat: async () => Promise.reject(new Error("Access denied")) },
			shell: {
				showItemInFolder: async (path: string) => {
					if (exists) revealedPaths.push(path);
					return exists;
				},
			},
		});
		return { revealedPaths };
	}

	afterEach(() => {
		vi.unstubAllGlobals();
		getDefaultStore().set(toastsAtom, []);
	});

	it("reveals the resolved file in the system file manager from the context menu", async () => {
		const { revealedPaths } = stubDesktop(true);
		renderFileLink("/Users/me/project");

		fireEvent.contextMenu(screen.getByRole("button", { name: /showcase\.tsx/ }));
		fireEvent.click(await screen.findByRole("menuitem", { name: /markdown\.reveal/ }));

		await waitFor(() => expect(revealedPaths).toEqual(["/Users/me/project/src/showcase.tsx"]));
	});

	it("tells the user when the file no longer exists instead of doing nothing", async () => {
		const { revealedPaths } = stubDesktop(false);
		renderFileLink("/Users/me/project");

		fireEvent.contextMenu(screen.getByRole("button", { name: /showcase\.tsx/ }));
		fireEvent.click(await screen.findByRole("menuitem", { name: /markdown\.reveal/ }));

		await waitFor(() =>
			expect(getDefaultStore().get(toastsAtom).map((toast) => toast.message)).toEqual(["markdown.fileMissing"]),
		);
		expect(revealedPaths).toEqual([]);
	});

	it("offers no reveal menu for files in a remote project", () => {
		stubDesktop(true);
		renderFileLink(formatSshProjectUri("host-1", "/srv/app"));

		fireEvent.contextMenu(screen.getByRole("button", { name: /showcase\.tsx/ }));

		expect(screen.queryByRole("menuitem")).toBeNull();
	});
});
