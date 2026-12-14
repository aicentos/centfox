import { describe, expect, it } from "vitest";
import {
	attachmentKindFor,
	attachmentName,
	MAX_ATTACHMENT_BYTES,
	planDownscale,
	prepareAttachment,
	validateAttachment,
} from "../src/lib/attachments";
import { base64ToBytes, bytesToBase64 } from "../src/lib/files";

function fakeFile(name: string, type: string, bytes: Uint8Array) {
	return {
		name,
		type,
		size: bytes.byteLength,
		arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
	};
}

describe("attachmentKindFor / attachmentName", () => {
	it("png/jpeg/webp/gif 是 image，svg/heic/其他按 file", () => {
		expect(attachmentKindFor("image/png")).toBe("image");
		expect(attachmentKindFor("image/jpeg")).toBe("image");
		expect(attachmentKindFor("image/svg+xml")).toBe("file");
		expect(attachmentKindFor("image/heic")).toBe("file");
		expect(attachmentKindFor("application/pdf")).toBe("file");
	});

	it("粘贴无名图片生成名字", () => {
		expect(attachmentName({ name: "", type: "image/png" })).toBe("pasted-image.png");
		expect(attachmentName({ name: "截图.png", type: "image/png" })).toBe("截图.png");
	});
});

describe("validateAttachment", () => {
	it("数量上限 6、空文件、非图片超限拒绝；普通图片超限放行待压缩", () => {
		expect(validateAttachment({ name: "a.png", type: "image/png", size: 10 }, 6)).toBe("too-many");
		expect(validateAttachment({ name: "a.txt", type: "text/plain", size: 0 }, 0)).toBe("empty");
		expect(validateAttachment({ name: "a.pdf", type: "application/pdf", size: MAX_ATTACHMENT_BYTES + 1 }, 0)).toBe(
			"too-large",
		);
		expect(validateAttachment({ name: "a.gif", type: "image/gif", size: MAX_ATTACHMENT_BYTES + 1 }, 0)).toBe(
			"too-large",
		);
		expect(
			validateAttachment({ name: "a.png", type: "image/png", size: MAX_ATTACHMENT_BYTES + 1 }, 0),
		).toBeUndefined();
		expect(
			validateAttachment({ name: "a.pdf", type: "application/pdf", size: MAX_ATTACHMENT_BYTES }, 0),
		).toBeUndefined();
	});
});

describe("planDownscale", () => {
	it("长边缩到 2048 且保持比例，不放大", () => {
		expect(planDownscale(4096, 2048)).toEqual({ width: 2048, height: 1024, scaled: true });
		expect(planDownscale(800, 600)).toEqual({ width: 800, height: 600, scaled: false });
		expect(planDownscale(1000, 4000)).toEqual({ width: 512, height: 2048, scaled: true });
	});
});

describe("prepareAttachment", () => {
	it("限内图片原样发送并带 data: 预览", async () => {
		const bytes = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
		const result = await prepareAttachment(fakeFile("a.png", "image/png", bytes), 0);
		if (!("attachment" in result)) throw new Error("expected attachment");
		expect(result.attachment.kind).toBe("image");
		expect(result.attachment.size).toBe(7);
		expect(base64ToBytes(result.attachment.dataBase64)).toEqual(bytes);
		expect(result.attachment.previewDataUrl).toBe(`data:image/png;base64,${bytesToBase64(bytes)}`);
	});

	it("限内文件按 file 发送，无预览", async () => {
		const result = await prepareAttachment(
			fakeFile("notes.md", "text/markdown", new TextEncoder().encode("# hi")),
			0,
		);
		if (!("attachment" in result)) throw new Error("expected attachment");
		expect(result.attachment.kind).toBe("file");
		expect(result.attachment.previewDataUrl).toBeUndefined();
	});

	it("超限文件/GIF 拒绝并带名字", async () => {
		const big = new Uint8Array(MAX_ATTACHMENT_BYTES + 1);
		expect(await prepareAttachment(fakeFile("big.pdf", "application/pdf", big), 0)).toEqual({
			reject: "too-large",
			name: "big.pdf",
		});
		expect(await prepareAttachment(fakeFile("anim.gif", "image/gif", big), 0)).toEqual({
			reject: "too-large",
			name: "anim.gif",
		});
	});

	it("超限图片解码不了时拒绝（node 无 createImageBitmap 走降级）", async () => {
		const big = new Uint8Array(MAX_ATTACHMENT_BYTES + 1);
		const result = await prepareAttachment(fakeFile("photo.png", "image/png", big), 0);
		expect(result).toEqual({ reject: "too-large", name: "photo.png" });
	});
});

describe("bytesToBase64", () => {
	it("与 base64ToBytes 往返一致（含大数组分块）", () => {
		const bytes = new Uint8Array(100_000).map((_, index) => index % 251);
		expect(base64ToBytes(bytesToBase64(bytes))).toEqual(bytes);
	});
});
