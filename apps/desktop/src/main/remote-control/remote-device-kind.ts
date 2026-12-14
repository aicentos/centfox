import type { RemoteClientKind } from "@centfox/remote-control";

/**
 * Browser self-names from the web client look like "Chrome · macOS". Records
 * paired before `clientKind` existed carry no kind, so the name is the only
 * signal left; anything that does not look like a browser stays a phone,
 * which is what every pre-web pairing actually was.
 */
const BROWSER_NAME_PATTERN = /\b(chrome|chromium|edge|safari|firefox|opera|brave|arc|vivaldi|yandex|web)\b|浏览器/i;

export function resolveRemoteClientKind(kind: RemoteClientKind | undefined, name: string): RemoteClientKind {
	if (kind) return kind;
	return BROWSER_NAME_PATTERN.test(name) ? "web" : "phone";
}
