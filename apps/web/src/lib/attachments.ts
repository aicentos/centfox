import { REMOTE_MAX_UPLOAD_BYTES, type RemoteUploadKind } from "@centfox/remote-control";
import { bytesToBase64 } from "./files";

/**
 * 附件发送：协议现成——每个附件先 session.upload（单帧 ≤700KB，
 * base64 前）拿 uploadId，再 session.prompt 带 attachments 引用；
 * uploadId 一次性、绑会话。口径与移动端 PromptDraft 对齐：最多
 * 6 个、图片超限自动缩小、其他文件超限拒绝、必须有文字才能发
 * （桌面 session.prompt 要求 text 非空）。
 */

export const MAX_ATTACHMENTS = 6;
export const MAX_ATTACHMENT_BYTES = REMOTE_MAX_UPLOAD_BYTES;
/** 图片长边上限：超过先缩到这个尺寸再谈质量，模型看图也够用。 */
export const MAX_IMAGE_SIDE = 2048;

export interface PromptAttachmentInput {
	readonly id: string;
	readonly kind: RemoteUploadKind;
	readonly name: string;
	readonly mimeType: string;
	readonly size: number;
	readonly dataBase64: string;
	/** 图片预览 data: URL（CSP img-src 不放 blob:，只能 data:）。 */
	readonly previewDataUrl?: string;
}

export type AttachmentReject = "too-many" | "too-large" | "empty";

export interface AttachmentFileLike {
	readonly name: string;
	readonly type: string;
	readonly size: number;
	arrayBuffer(): Promise<ArrayBuffer>;
}

/** 模型能直接看的图片类型；其余（含 svg/heic）按文件发，桌面存盘给路径。 */
const IMAGE_MIME_TYPES: ReadonlySet<string> = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);

export function attachmentKindFor(mimeType: string): RemoteUploadKind {
	return IMAGE_MIME_TYPES.has(mimeType.toLowerCase()) ? "image" : "file";
}

export function attachmentName(file: { readonly name: string; readonly type: string }): string {
	const name = file.name.trim();
	if (name) return name;
	const extension = file.type.split("/")[1]?.replace("jpeg", "jpg") ?? "bin";
	return `pasted-image.${extension}`;
}

/**
 * 入队前校验（不含图片压缩结果）：数量、空文件、非图片/GIF 超限。
 * 普通图片超限不拒绝——prepareAttachment 会缩小到限内。
 */
export function validateAttachment(
	file: { readonly name: string; readonly type: string; readonly size: number },
	existingCount: number,
): AttachmentReject | undefined {
	if (existingCount >= MAX_ATTACHMENTS) return "too-many";
	if (file.size === 0) return "empty";
	const compressible = attachmentKindFor(file.type) === "image" && file.type.toLowerCase() !== "image/gif";
	if (file.size > MAX_ATTACHMENT_BYTES && !compressible) return "too-large";
	return undefined;
}

/** 长边缩到 maxSide 的目标尺寸（不放大）。 */
export function planDownscale(
	width: number,
	height: number,
	maxSide: number = MAX_IMAGE_SIDE,
): { readonly width: number; readonly height: number; readonly scaled: boolean } {
	const longest = Math.max(width, height);
	if (longest <= maxSide || longest === 0) return { width, height, scaled: false };
	const scale = maxSide / longest;
	return {
		width: Math.max(1, Math.round(width * scale)),
		height: Math.max(1, Math.round(height * scale)),
		scaled: true,
	};
}

let attachmentCounter = 0;

function toInput(kind: RemoteUploadKind, name: string, mimeType: string, bytes: Uint8Array): PromptAttachmentInput {
	const dataBase64 = bytesToBase64(bytes);
	return {
		id: `att-${Date.now()}-${attachmentCounter++}`,
		kind,
		name,
		mimeType,
		size: bytes.byteLength,
		dataBase64,
		previewDataUrl: kind === "image" ? `data:${mimeType};base64,${dataBase64}` : undefined,
	};
}

/**
 * 把一个文件准备成可发送附件：图片超限/过大时经 canvas 缩小并转
 * JPEG（逐步降质量、再缩尺寸，直到 ≤700KB）；解码不了的图片
 * （如 Chrome 里的 HEIC）限内按文件发、超限拒绝。返回拒绝原因
 * 时由 UI 按 i18n 提示，name 带回去拼文案。
 */
export async function prepareAttachment(
	file: AttachmentFileLike,
	existingCount: number,
): Promise<
	{ readonly attachment: PromptAttachmentInput } | { readonly reject: AttachmentReject; readonly name: string }
> {
	const name = attachmentName(file);
	const reject = validateAttachment(file, existingCount);
	if (reject) return { reject, name };
	const mimeType = file.type || "application/octet-stream";
	const kind = attachmentKindFor(mimeType);

	if (kind === "image" && file.size > MAX_ATTACHMENT_BYTES) {
		const blob = new Blob([await file.arrayBuffer()], { type: mimeType });
		const compressed = await compressImage(blob).catch(() => undefined);
		if (!compressed) return { reject: "too-large", name };
		const jpegName = `${name.replace(/\.[^.]+$/, "")}.jpg`;
		return { attachment: toInput("image", jpegName, "image/jpeg", compressed) };
	}

	const bytes = new Uint8Array(await file.arrayBuffer());
	if (bytes.byteLength === 0) return { reject: "empty", name };
	if (bytes.byteLength > MAX_ATTACHMENT_BYTES) return { reject: "too-large", name };
	// 限内图片也顺手纠正超大尺寸？不：原图保真优先，桌面/模型自己处理。
	return { attachment: toInput(kind, name, mimeType, bytes) };
}

/** canvas 缩小转 JPEG；浏览器无 createImageBitmap/canvas 时抛错由调用方降级。 */
async function compressImage(blob: Blob): Promise<Uint8Array | undefined> {
	const bitmap = await createImageBitmap(blob);
	try {
		let { width, height } = planDownscale(bitmap.width, bitmap.height);
		for (let attempt = 0; attempt < 5; attempt++) {
			for (const quality of [0.85, 0.7, 0.55, 0.4]) {
				const bytes = await renderJpeg(bitmap, width, height, quality);
				if (bytes && bytes.byteLength <= MAX_ATTACHMENT_BYTES) return bytes;
			}
			width = Math.max(1, Math.round(width * 0.75));
			height = Math.max(1, Math.round(height * 0.75));
		}
		return undefined;
	} finally {
		bitmap.close();
	}
}

async function renderJpeg(
	bitmap: ImageBitmap,
	width: number,
	height: number,
	quality: number,
): Promise<Uint8Array | undefined> {
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	const context = canvas.getContext("2d");
	if (!context) return undefined;
	// JPEG 无透明通道：白底合成，避免透明 PNG 变黑底。
	context.fillStyle = "#ffffff";
	context.fillRect(0, 0, width, height);
	context.drawImage(bitmap, 0, 0, width, height);
	const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
	if (!blob) return undefined;
	return new Uint8Array(await blob.arrayBuffer());
}
