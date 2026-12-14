/** Map an absolute local path to the privileged centfox-file:// scheme (ADR-0027). */
export function toCentfoxFileUrl(path: string): string {
	const normalized = path.replaceAll("\\", "/");
	const prefix = normalized.startsWith("/") ? "" : "/";
	return `centfox-file://local${prefix}${encodeURI(normalized)}`;
}
