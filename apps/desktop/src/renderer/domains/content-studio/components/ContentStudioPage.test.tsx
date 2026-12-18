// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ContentStudioPage } from "./ContentStudioPage";

const navigate = vi.hoisted(() => vi.fn());
const prefill = vi.hoisted(() => vi.fn());

vi.mock("@tanstack/react-router", () => ({
	useNavigate: () => navigate,
}));
vi.mock("jotai", () => ({
	useAtomValue: () => "/tmp/conversation",
}));
vi.mock("@shared/store/atoms", () => ({
	defaultConversationCwdAtom: {},
}));
vi.mock("@shared/store/session-input-draft", () => ({
	prefillNewSessionInputDraft: prefill,
}));
vi.mock("react-i18next", () => ({
	useTranslation: () => ({
		t: (key: string, options?: Record<string, unknown>) =>
			options ? `${key}:${Object.values(options).join(",")}` : key,
	}),
}));

beforeEach(() => {
	localStorage.clear();
	navigate.mockClear();
	prefill.mockClear();
});
afterEach(cleanup);

describe("ContentStudioPage", () => {
	it("新建项目 → 填提示词/台词 → SRT 出现 → 生成视频预填新会话草稿并跳转", () => {
		render(<ContentStudioPage />);
		expect(screen.getByText("projects.empty")).toBeTruthy();

		fireEvent.click(screen.getByRole("button", { name: /projects\.new/ }));
		// 默认一镜，提示词为空时生成按钮禁用
		const generate = screen.getByRole("button", { name: /shots\.generate/ }) as HTMLButtonElement;
		expect(generate.disabled).toBe(true);

		fireEvent.change(screen.getByLabelText(/shots\.prompt/), {
			target: { value: "雨夜桥头，女主撑伞回头" },
		});
		fireEvent.change(screen.getByLabelText(/shots\.dialogue/), {
			target: { value: "你终于来了。" },
		});
		expect(screen.getByText(/00:00:00,000 --> 00:00:15,000/)).toBeTruthy();
		expect(generate.disabled).toBe(false);

		fireEvent.click(generate);
		expect(prefill).toHaveBeenCalledTimes(1);
		const [cwd, draft] = prefill.mock.calls[0] as [string, string];
		expect(cwd).toBe("/tmp/conversation");
		expect(draft).toContain("雨夜桥头，女主撑伞回头");
		expect(navigate).toHaveBeenCalledWith({
			to: "/new-session",
			search: { cwd: encodeURIComponent("/tmp/conversation") },
		});

		// 项目已落 localStorage
		expect(localStorage.getItem("centfox-content-studio-v1")).toContain("雨夜桥头");
	});

	it("加镜后可排序与删除", () => {
		render(<ContentStudioPage />);
		fireEvent.click(screen.getByRole("button", { name: /projects\.new/ }));
		fireEvent.click(screen.getByRole("button", { name: /shots\.add/ }));
		expect(screen.getAllByRole("button", { name: /shots\.generate/ })).toHaveLength(2);

		fireEvent.click(screen.getAllByRole("button", { name: "shots.remove" })[0]);
		expect(screen.getAllByRole("button", { name: /shots\.generate/ })).toHaveLength(1);
	});
});
