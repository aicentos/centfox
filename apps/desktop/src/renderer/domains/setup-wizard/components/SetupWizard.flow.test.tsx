// @vitest-environment jsdom

import { authSignedInAtom, authTokenAtom, authUserAtom } from "@shared/store/atoms";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { createElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const flags = vi.hoisted(() => ({ cloud: true, mac: false }));

vi.mock("@/shared/feature-flags", () => ({
	isCloudBuildEnabled: () => flags.cloud,
}));

vi.mock("@shared/lib/platform", () => ({
	get isMac() {
		return flags.mac;
	},
}));

vi.mock("react-i18next", () => ({
	useTranslation: () => ({
		t: (key: string, values?: Record<string, string | number>) =>
			key === "setupWizard.login.signedInDesc" ? `欢迎回来，${values?.name ?? ""}` : key,
	}),
}));

vi.mock("motion/react", () => {
	const motionOnly = new Set([
		"animate",
		"exit",
		"initial",
		"transition",
		"variants",
		"whileHover",
		"whileTap",
		"layout",
		"layoutId",
	]);
	const cache = new Map<string, (props: { children?: ReactNode } & Record<string, unknown>) => JSX.Element>();
	const motion = new Proxy(
		{},
		{
			get: (_target, tag: string) => {
				const existing = cache.get(tag);
				if (existing) return existing;
				const component = ({ children, ...rest }: { children?: ReactNode } & Record<string, unknown>) => {
					const domProps = Object.fromEntries(
						Object.entries(rest).filter(([key]) => !motionOnly.has(key)),
					);
					return createElement(tag, domProps, children);
				};
				cache.set(tag, component);
				return component;
			},
		},
	);
	return {
		AnimatePresence: ({ children }: { children?: ReactNode }) => <>{children}</>,
		LayoutGroup: ({ children }: { children?: ReactNode }) => <>{children}</>,
		motion,
	};
});

vi.mock("./steps/LanguageAppearanceStep", () => ({
	LanguageAppearanceStep: () => <div data-testid="language-step" />,
}));

vi.mock("./steps/ExecutionModeStep", () => ({
	ExecutionModeStep: () => <div data-testid="execution-mode-step" />,
}));

vi.mock("./steps/AicentosStep", () => ({
	AicentosStep: () => <div data-testid="aicentos-step" />,
}));

vi.mock("./steps/DefaultModelStep", () => ({
	DefaultModelStep: () => <div data-testid="default-model-step" />,
}));

vi.mock("./steps/FirstMessageStep", () => ({
	FirstMessageStep: () => <div data-testid="first-message-step" />,
}));

vi.mock("@shared/components/cloud-slots", async () => {
	const { LoginStep } = await import("../../../cloud/auth/components/LoginStep");
	return {
		CloudLoginStep: ({ onSuccess }: { onSuccess: () => void }) => <LoginStep onSuccess={onSuccess} />,
	};
});

import { SETUP_WIZARD_STORAGE_KEY } from "../storage";
import { SetupWizard } from "./SetupWizard";

function installCentfoxStub(): void {
	Object.defineProperty(window, "centfox", {
		configurable: true,
		value: {
			auth: {
				startOAuth: vi.fn(async () => undefined),
				reopenOAuth: vi.fn(async () => undefined),
				onOAuthCallback: vi.fn(() => () => undefined),
				onOAuthRejected: vi.fn(() => () => undefined),
			},
		},
	});
}

function renderWizard(store = createStore()) {
	const view = render(
		<Provider store={store}>
			<SetupWizard />
		</Provider>,
	);
	return { store, ...view };
}

function clickText(text: string): void {
	fireEvent.click(screen.getByText(text));
}

describe("SetupWizard 引导流程", () => {
	beforeEach(() => {
		flags.cloud = true;
		flags.mac = false;
		localStorage.clear();
		installCentfoxStub();
	});

	it("登录后自动前进到 Aicentos 导入步；点「上一步」停在已登录登录步并可继续回退", async () => {
		const { store } = renderWizard();
		expect(screen.getByTestId("language-step")).toBeTruthy();

		clickText("setupWizard.next");
		expect(screen.getByTestId("execution-mode-step")).toBeTruthy();

		clickText("setupWizard.next");
		expect(screen.getByText("login.oauthButton")).toBeTruthy();
		expect(screen.queryByText("setupWizard.login.signedInTitle")).toBeNull();

		act(() => {
			store.set(authTokenAtom, "token-ada");
			store.set(authSignedInAtom, true);
			store.set(authUserAtom, {
				id: 1,
				username: "ada",
				nickname: "Ada",
				avatar: "",
			});
		});

		await waitFor(() => expect(screen.getByTestId("aicentos-step")).toBeTruthy());

		clickText("setupWizard.back");
		expect(screen.getByText("setupWizard.login.signedInTitle")).toBeTruthy();
		expect(screen.getByText("欢迎回来，Ada")).toBeTruthy();
		expect(screen.queryByText("login.oauthButton")).toBeNull();
		expect(screen.queryByText("setupWizard.login.optionalHint")).toBeNull();
		expect(screen.queryByTestId("aicentos-step")).toBeNull();

		clickText("setupWizard.back");
		expect(screen.getByTestId("execution-mode-step")).toBeTruthy();

		clickText("setupWizard.back");
		expect(screen.getByTestId("language-step")).toBeTruthy();
	});

	it("已完成登录的用户可沿已登录登录步走完导入/默认模型/首条消息并完成引导", () => {
		const { store } = renderWizard();
		act(() => {
			store.set(authTokenAtom, "token-ada");
			store.set(authSignedInAtom, true);
			store.set(authUserAtom, { id: 2, username: "grace", nickname: "", avatar: "" });
		});
		// 在语言外观步变为已登录不应跳步
		expect(screen.getByTestId("language-step")).toBeTruthy();

		clickText("setupWizard.next");
		expect(screen.getByTestId("execution-mode-step")).toBeTruthy();

		clickText("setupWizard.next");
		expect(screen.getByText("setupWizard.login.signedInTitle")).toBeTruthy();
		expect(screen.getByText("欢迎回来，grace")).toBeTruthy();

		clickText("setupWizard.next");
		expect(screen.getByTestId("aicentos-step")).toBeTruthy();

		clickText("setupWizard.next");
		expect(screen.getByTestId("default-model-step")).toBeTruthy();

		clickText("setupWizard.next");
		expect(screen.getByTestId("first-message-step")).toBeTruthy();

		clickText("setupWizard.getStarted");
		expect(screen.queryByTestId("first-message-step")).toBeNull();
		expect(localStorage.getItem(SETUP_WIZARD_STORAGE_KEY)).toBe("1");
	});

	it("未登录时可从登录步继续到 Aicentos 导入步，跳过会关闭并标记完成", () => {
		renderWizard();
		clickText("setupWizard.next");
		expect(screen.getByTestId("execution-mode-step")).toBeTruthy();

		clickText("setupWizard.next");
		expect(screen.getByText("login.oauthButton")).toBeTruthy();

		clickText("setupWizard.next");
		expect(screen.getByTestId("aicentos-step")).toBeTruthy();

		fireEvent.click(screen.getByText("setupWizard.skip"));
		expect(screen.queryByTestId("aicentos-step")).toBeNull();
		expect(localStorage.getItem(SETUP_WIZARD_STORAGE_KEY)).toBe("1");
	});

	it("已登录用户首次打开向导时不含登录步", () => {
		const store = createStore();
		store.set(authTokenAtom, "token-signed-in");
		store.set(authSignedInAtom, true);
		renderWizard(store);

		expect(screen.getByTestId("language-step")).toBeTruthy();
		clickText("setupWizard.next");
		expect(screen.getByTestId("execution-mode-step")).toBeTruthy();

		clickText("setupWizard.next");
		expect(screen.getByTestId("aicentos-step")).toBeTruthy();
		expect(screen.queryByText("login.oauthButton")).toBeNull();
	});
});
