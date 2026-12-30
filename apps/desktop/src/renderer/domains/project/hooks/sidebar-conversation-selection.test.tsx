// @vitest-environment jsdom
import { conversationTagsAtom, runningSessionPathsAtom, sessionContextMenuAtom } from "@shared/store/atoms";
import { createStore, Provider } from "jotai";
import type { PropsWithChildren } from "react";
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
	type SidebarConversationInfo,
	sidebarConversationKey,
} from "../services/sidebar-conversation-projection";
import { useDefaultSessionListModel } from "./useDefaultSessionListModel";
import { useProjectGroupModel } from "./useProjectGroupModel";

vi.mock("react-i18next", () => ({
	useTranslation: () => ({ t: (key: string) => key, i18n: { language: "zh" } }),
}));

const ordinarySession: SidebarConversationInfo = {
	kind: "conversation",
	id: "ordinary-session",
	path: "C:/sessions/ordinary.jsonl",
	cwd: "C:/project",
	firstMessage: "Continue unfinished work",
	modifiedAt: 2,
};

const otherSession: SidebarConversationInfo = {
	kind: "conversation",
	id: "other-session",
	path: "C:/sessions/other.jsonl",
	cwd: "C:/project",
	firstMessage: "Other task",
	modifiedAt: 3,
};

const sessions = [ordinarySession, otherSession];
const noop = (): void => {};
const wrapper = ({ children }: PropsWithChildren): JSX.Element => <Provider>{children}</Provider>;

function runningWrapper(path: string): ({ children }: PropsWithChildren) => JSX.Element {
	const store = createStore();
	store.set(runningSessionPathsAtom, new Set([path]));
	return ({ children }: PropsWithChildren): JSX.Element => <Provider store={store}>{children}</Provider>;
}

describe("sidebar conversation selection", () => {
	it("selects only the active conversation in the default conversation list", () => {
		const { result } = renderHook(
			() =>
				useDefaultSessionListModel({
					activeSessionPath: otherSession.path,
					cwd: ordinarySession.cwd,
					filter: "conversation",
					onRenameSession: noop,
					onSelectSession: noop,
					sessions,
				}),
			{ wrapper },
		);

		expect(result.current.sessions.filter((session) => session.active).map((session) => session.key)).toEqual([
			"conversation:C:/sessions/other.jsonl",
		]);
	});

	it("selects only the active conversation inside a project", () => {
		const { result } = renderHook(
			() =>
				useProjectGroupModel({
					activeSessionPath: otherSession.path,
					isExpanded: true,
					onCollapse: noop,
					onExpand: noop,
					onNavigateProject: noop,
					onNewSession: noop,
					onRenameSession: noop,
					onSelectSession: noop,
					project: { cwd: ordinarySession.cwd, name: "OpenCentfox", sessionCount: sessions.length, type: "normal" },
					sessions,
				}),
			{ wrapper },
		);

		expect(result.current.sessionViews.filter((session) => session.active).map((session) => session.key)).toEqual([
			"conversation:C:/sessions/other.jsonl",
		]);
	});

	it("marks running conversations in both sidebar placements", () => {
		const defaultList = renderHook(
			() =>
				useDefaultSessionListModel({
					activeSessionPath: "",
					cwd: ordinarySession.cwd,
					filter: "conversation",
					onRenameSession: noop,
					onSelectSession: noop,
					sessions: [otherSession],
				}),
			{ wrapper: runningWrapper(otherSession.path) },
		);
		const projectList = renderHook(
			() =>
				useProjectGroupModel({
					activeSessionPath: "",
					isExpanded: true,
					onCollapse: noop,
					onExpand: noop,
					onNavigateProject: noop,
					onNewSession: noop,
					onRenameSession: noop,
					onSelectSession: noop,
					project: { cwd: ordinarySession.cwd, name: "OpenCentfox", sessionCount: 1, type: "normal" },
					sessions: [otherSession],
				}),
			{ wrapper: runningWrapper(otherSession.path) },
		);

		expect(defaultList.result.current.sessions[0]?.running).toBe(true);
		expect(projectList.result.current.sessionViews[0]?.running).toBe(true);
	});

	it("opens a mutable context menu from the default conversation list", () => {
		const store = createStore();
		const { result } = renderHook(
			() =>
				useDefaultSessionListModel({
					activeSessionPath: "",
					cwd: ordinarySession.cwd,
					filter: "conversation",
					onRenameSession: noop,
					onSelectSession: noop,
					sessions: [otherSession],
				}),
			{ wrapper: ({ children }) => <Provider store={store}>{children}</Provider> },
		);
		act(() =>
			result.current.actions.openContextMenu(
				{ clientX: 24, clientY: 36 } as React.MouseEvent,
				otherSession,
			),
		);

		expect(store.get(sessionContextMenuAtom)).toEqual({
			x: 24,
			y: 36,
			session: otherSession,
			allowMutations: true,
			canTag: true,
			independent: true,
		});
	});

	it("opens the same mutable context menu inside a project", () => {
		const store = createStore();
		const { result } = renderHook(
			() =>
				useProjectGroupModel({
					activeSessionPath: "",
					isExpanded: true,
					onCollapse: noop,
					onExpand: noop,
					onNavigateProject: noop,
					onNewSession: noop,
					onRenameSession: noop,
					onSelectSession: noop,
					project: { cwd: ordinarySession.cwd, name: "OpenCentfox", sessionCount: 1, type: "normal" },
					sessions: [otherSession],
				}),
			{ wrapper: ({ children }) => <Provider store={store}>{children}</Provider> },
		);
		const preventDefault = vi.fn();

		act(() =>
			result.current.actions.openSessionContextMenu(
				{ clientX: 48, clientY: 72, preventDefault } as unknown as React.MouseEvent,
				otherSession,
			),
		);

		expect(preventDefault).toHaveBeenCalledOnce();
		expect(store.get(sessionContextMenuAtom)).toEqual({
			x: 48,
			y: 72,
			session: otherSession,
			allowMutations: true,
			canTag: false,
			independent: false,
		});
	});

	it("renames a session from the default conversation list", () => {
		const onRenameSession = vi.fn();
		const { result } = renderHook(
			() =>
				useDefaultSessionListModel({
					activeSessionPath: "",
					cwd: ordinarySession.cwd,
					filter: "conversation",
					onRenameSession,
					onSelectSession: noop,
					sessions: [otherSession],
				}),
			{ wrapper },
		);

		act(() => result.current.actions.rename(otherSession, "Renamed"));
		expect(onRenameSession).toHaveBeenCalledWith(ordinarySession.cwd, otherSession.path, "Renamed");
	});

	it("平铺列表里项目会话的选中与重命名按行所属项目的 cwd 路由", () => {
		const defaultCwd = "C:/default-conversations";
		const projectCwd = "C:/project-b";
		const projectSession: SidebarConversationInfo = {
			kind: "conversation",
			id: "project-session",
			path: "C:/sessions/project.jsonl",
			cwd: projectCwd,
			firstMessage: "Work on B",
			modifiedAt: 4,
		};
		const onSelectSession = vi.fn();
		const onRenameSession = vi.fn();
		const store = createStore();
		const { result } = renderHook(
			() =>
				useDefaultSessionListModel({
					activeSessionPath: "",
					cwd: defaultCwd,
					filter: "conversation",
					onRenameSession,
					onSelectSession,
					projectOrigins: new Map([
						[sidebarConversationKey(projectSession), { cwd: projectCwd, projectLabel: "B" }],
					]),
				sessions: [projectSession, ordinarySession],
			}),
		{ wrapper: ({ children }) => <Provider store={store}>{children}</Provider> },
	);

		act(() => result.current.actions.select(projectSession));
		expect(onSelectSession).toHaveBeenCalledWith(projectCwd, projectSession);

		act(() => result.current.actions.rename(projectSession, "Renamed"));
		expect(onRenameSession).toHaveBeenCalledWith(projectCwd, projectSession.path, "Renamed");

		// 默认区自己的会话不在表里，仍用传入的默认区 cwd 路由。
		act(() => result.current.actions.select(ordinarySession));
		expect(onSelectSession).toHaveBeenLastCalledWith(defaultCwd, ordinarySession);

		// 项目会话不能在菜单里单独换空间，默认区自己的会话可以。
		act(() =>
			result.current.actions.openContextMenu(
				{ clientX: 1, clientY: 2 } as React.MouseEvent,
				projectSession,
			),
		);
		expect(store.get(sessionContextMenuAtom)?.independent).toBe(false);
		act(() =>
			result.current.actions.openContextMenu(
				{ clientX: 1, clientY: 2 } as React.MouseEvent,
				ordinarySession,
			),
		);
		expect(store.get(sessionContextMenuAtom)?.independent).toBe(true);
	});
});
