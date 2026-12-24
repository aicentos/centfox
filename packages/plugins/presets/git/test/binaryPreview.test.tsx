// @vitest-environment jsdom
<<<<<<< HEAD
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FileVersionSource, FileVersions } from "../src/git/fileVersions";
import { BinaryFilePreview } from "../src/components/BinaryFilePreview";
import { readFileVersion } from "../src/git/fileVersions";
=======
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, realpathSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PluginCommandApi, PluginFsApi } from "@centfox-org/plugin-sdk";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { HostFilePreviewProvider } from "@centfox-org/theme-ui/file-preview/host-file-preview";
import type { FilePreviewProps } from "@centfox-org/theme-ui/file-preview/host-file-preview";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GitChanges } from "../src/components/GitChanges";
import { GitPanel } from "../src/components/GitPanel";
import { setFsApi, setGitCommand, setPanelOpener, setPanelResizer } from "../src/git/runtime";
import { handleConversationEvent, requestReview, resetTurnReviews } from "../src/git/turnReview";
>>>>>>> 11d7bcc60d (feat(plugin-git): Git 面板改成文件面板的样子，所有文件的差异连成一页)

vi.mock("@centfox-org/plugin-sdk", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@centfox-org/plugin-sdk")>();
	return {
		...actual,
		// 文案键原样返回，断言才不依赖某种语言的译文。
		useTranslation: () => ({ t: (key: string) => key, locale: "en" }),
	};
});

vi.mock("../src/git/fileVersions", async (importOriginal) => {
	const actual = await importOriginal<typeof import("../src/git/fileVersions")>();
	return { ...actual, readFileVersion: vi.fn(async () => new Uint8Array([1, 2, 3])) };
});

const requested = (): FileVersionSource[] => vi.mocked(readFileVersion).mock.calls.map(([source]) => source);

function versions(name: string): FileVersions {
	return {
		name,
		before: { kind: "object", root: "/repo", spec: `HEAD:${name}` },
		after: { kind: "object", root: "/repo", spec: `:${name}` },
	};
}

afterEach(() => {
	cleanup();
	vi.mocked(readFileVersion).mockClear();
});

/**
 * git 判为二进制时改看文件本身，可在「改后 / 改前」之间切换。
 * 切换下一个文件时面板不会重新挂载组件，所以选择必须跟着文件走。
 */
describe("BinaryFilePreview", () => {
	it("新文件先显示改后版本，两个版本都能切", async () => {
		const first = versions("report.docx");
		render(<BinaryFilePreview versions={first} />);
		await waitFor(() => expect(requested()).toEqual([first.after]));

		fireEvent.click(screen.getByText("binaryPreview.before"));
		await waitFor(() => expect(requested()).toEqual([first.after, first.before]));

<<<<<<< HEAD
		fireEvent.click(screen.getByText("binaryPreview.after"));
		await waitFor(() => expect(requested()).toEqual([first.after, first.before, first.after]));
=======
		expect(await shown()).toBe(`验收报告.docx:${bytesOf(FINAL)}`);
		expect(screen.queryByText("diff.binary")).toBeNull();
		fireEvent.click(screen.getByRole("button", { name: "binaryPreview.before" }));
		expect(await shown()).toBe(`验收报告.docx:${bytesOf(DRAFT)}`);

		// A deleted document only has its old content, and says so.
		fireEvent.click(screen.getByRole("button", { name: /旧表格\.docx/ }));
		const deleted = within(document.querySelector('[data-diff-key="旧表格.docx"]') as HTMLElement);
		expect(await deleted.findByText("binaryPreview.deletedHint")).toBeTruthy();
		expect((await deleted.findByTestId("file-preview")).textContent).toBe(`旧表格.docx:${bytesOf(OLD_FORM)}`);
		expect(deleted.queryByRole("button", { name: "binaryPreview.after" })).toBeNull();
>>>>>>> 11d7bcc60d (feat(plugin-git): Git 面板改成文件面板的样子，所有文件的差异连成一页)
	});

	it("换到下一个文件时回到改后，不沿用上一个文件选的改前", async () => {
		const first = versions("report.docx");
		const { rerender } = render(<BinaryFilePreview versions={first} />);
		await waitFor(() => expect(requested()).toEqual([first.after]));

		fireEvent.click(screen.getByText("binaryPreview.before"));
		await waitFor(() => expect(requested()).toEqual([first.after, first.before]));

		const second = versions("budget.xlsx");
		rerender(<BinaryFilePreview versions={second} />);

		// 仍然读的是上一份的改前版本就算错：那时屏幕上会显示别的文件的旧内容。
		await waitFor(() => expect(requested()).toEqual([first.after, first.before, second.after]));
	});

	it("只有改后一个版本时不显示切换条", async () => {
		const added: FileVersions = { name: "fresh.png", before: null, after: { kind: "object", root: "/repo", spec: ":fresh.png" } };
		render(<BinaryFilePreview versions={added} />);

		await waitFor(() => expect(requested()).toEqual([added.after]));
		expect(screen.queryByText("binaryPreview.before")).toBeNull();
		expect(screen.queryByText("binaryPreview.after")).toBeNull();
	});
});
