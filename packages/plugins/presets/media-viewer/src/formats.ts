export const IMAGE_EXTENSIONS = [
	"png", "jpg", "jpeg", "jfif", "gif", "webp", "ico", "bmp", "avif", "apng",
];

export const AUDIO_EXTENSIONS = [
	"mp3", "wav", "ogg", "flac", "m4a", "m4b", "aac", "opus", "webm", "weba",
];

export const VIDEO_EXTENSIONS = ["mp4", "webm", "ogv", "mov", "m4v", "mkv"];

export const MEDIA_EXTENSIONS = Array.from(
	new Set([...IMAGE_EXTENSIONS, ...AUDIO_EXTENSIONS, ...VIDEO_EXTENSIONS]),
);

export function isImageExtension(ext: string): boolean {
	return IMAGE_EXTENSIONS.includes(ext);
}

export function isAudioExtension(ext: string): boolean {
	return AUDIO_EXTENSIONS.includes(ext);
}

export function isVideoExtension(ext: string): boolean {
	return VIDEO_EXTENSIONS.includes(ext);
}
