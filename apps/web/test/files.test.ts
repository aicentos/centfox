import { describe, expect, it } from "vitest";
import {
	breadcrumbs,
	extractFilePaths,
	FilePreviewError,
	formatBytes,
	previewKind,
	readFileInChunks,
} from "../src/lib/files";

const b64 = (text: string) => Buffer.from(text, "utf8").toString("base64");

describe("readFileInChunks", () => {
	it("按 offset 拼接、透传 modifiedAt、上报进度", async () => {
		const calls: Array<{ offset: number; modifiedAt?: number }> = [];
		const progress: number[] = [];
		const file = await readFileInChunks(
			async (payload) => {
				calls.push({ offset: payload.offset, modifiedAt: payload.modifiedAt });
				const data = payload.offset === 0 ? b64("hello ") : b64("world");
				return { data, offset: payload.offset, totalSize: 11, modifiedAt: 42, mimeType: "text/plain" };
			},
			"a.txt",
			{ onProgress: (p) => progress.push(p.received) },
		);
		expect(new TextDecoder().decode(file.bytes)).toBe("hello world");
		expect(calls).toEqual([
			{ offset: 0, modifiedAt: undefined },
			{ offset: 6, modifiedAt: 42 },
		]);
		expect(progress).toEqual([6, 11]);
	});

	it("超 10MB 首块即拒绝，取消在块间生效，畸形块拒绝", async () => {
		await expect(
			readFileInChunks(
				async () => ({ data: "", offset: 0, totalSize: 11 * 1024 * 1024, modifiedAt: 1, mimeType: "x" }),
				"big.bin",
			),
		).rejects.toMatchObject({ code: "too_large" });
		const controller = new AbortController();
		controller.abort();
		await expect(
			readFileInChunks(async () => undefined, "a.txt", { signal: controller.signal }),
		).rejects.toBeInstanceOf(FilePreviewError);
		await expect(readFileInChunks(async () => undefined, "a.txt")).rejects.toMatchObject({
			code: "malformed_chunk",
		});
	});
});

describe("previewKind", () => {
	it("markdown/图片/PDF/文本/二进制分发，HTML 按文本", () => {
		expect(previewKind("text/markdown", "README.md")).toBe("markdown");
		expect(previewKind("image/png", "a.png")).toBe("image");
		expect(previewKind("application/pdf", "a.pdf")).toBe("pdf");
		expect(previewKind("text/html", "index.html")).toBe("text");
		expect(previewKind("application/octet-stream", "main.ts")).toBe("text");
		expect(previewKind("application/zip", "a.zip")).toBe("binary");
	});
});

describe("breadcrumbs / extractFilePaths / formatBytes", () => {
	it("相对、home、绝对路径面包屑", () => {
		expect(breadcrumbs("", "根")).toEqual([{ label: "根", path: "" }]);
		expect(breadcrumbs("src/lib", "根").map((c) => c.path)).toEqual(["", "src", "src/lib"]);
		expect(breadcrumbs("~/docs/a.md", "根").map((c) => c.path)).toEqual(["", "~", "~/docs", "~/docs/a.md"]);
		expect(breadcrumbs("/etc/hosts", "根").map((c) => c.path)).toEqual(["", "/etc", "/etc/hosts"]);
	});

	it("提取转写路径，去重去尾标点，不误报 URL", () => {
		const text = "改了 src/lib/files.ts 和 ~/notes/a.md，见 https://example.com/x/y.ts 与 file:///tmp/b.log。";
		expect(extractFilePaths(text)).toEqual(["src/lib/files.ts", "~/notes/a.md", "file:///tmp/b.log"]);
	});

	it("字节格式化", () => {
		expect(formatBytes(512)).toBe("512 B");
		expect(formatBytes(2048)).toBe("2.0 KB");
		expect(formatBytes(3 * 1024 * 1024)).toBe("3.0 MB");
	});
});
