export type FilePreviewKind = "image" | "file";

export interface FilePreviewItem {
	name: string;
	url?: string;
	path?: string;
	kind?: FilePreviewKind;
	mime?: string;
	size?: number;
}

export interface FilePreviewContext {
	items: FilePreviewItem[];
	index: number;
}

export const IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "jfif", "gif", "webp", "ico", "bmp", "avif", "apng"]);
export const AUDIO_EXTENSIONS = new Set(["mp3", "wav", "ogg", "flac", "m4a", "m4b", "aac", "opus", "webm", "weba"]);
export const VIDEO_EXTENSIONS = new Set(["mp4", "webm", "ogv", "mov", "m4v", "mkv"]);

/** 无扩展名但本身即格式名的知名文件（小写全名即扩展名口径）。 */
const EXTENSIONLESS_FORMAT_NAMES = new Set([
	"dockerfile",
	"makefile",
	"cmakelists.txt",
	"license",
	"licence",
	"notice",
	"readme",
	"changelog",
	"authors",
	"copying",
	"gemfile",
	"rakefile",
	"podfile",
	"brewfile",
	"vagrantfile",
	"justfile",
	"taskfile",
]);

export function getExtension(name: string): string {
	const base = name.split(/[\\/]/).pop() ?? name;
	const lower = base.toLowerCase();
	if (EXTENSIONLESS_FORMAT_NAMES.has(lower)) return lower;
	// 点文件（.gitignore / .env / .npmrc）：全名即格式名。
	if (lower.startsWith(".") && !lower.slice(1).includes(".")) return lower.slice(1);
	const dotIdx = base.lastIndexOf(".");
	if (dotIdx <= 0) return "";
	return base.substring(dotIdx + 1).toLowerCase();
}

export function getPreviewLabel(item: FilePreviewItem): string {
	return item.name;
}
