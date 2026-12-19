import { describe, expect, it } from "vitest";
import { collectViolations } from "./check-sync-release-guards.mjs";

const files = {
	"apps/desktop/package.json": JSON.stringify({ version: "0.1.12" }),
	"website/src/pages/download.tsx": 'export const DOWNLOAD_VERSION = "0.1.12";',
	"CHANGELOG.md": "## [0.1.12] - 2026-12-18",
	"bun.lock": '"version": "0.1.12"',
	"apps/desktop/src/main/plugins/plugin-protocol.ts": "astravia-plugin astravia-host",
	"apps/desktop/src/main/plugins/plugin-service-provider-service.ts": "(?:CENTFOX|ASTRAVIA)_SERVICE_",
};
const read = (rel) => files[rel] ?? "";
const exists = () => true;

describe("sync-release guards", () => {
	it("passes when version places and rename aliases agree", () => {
		expect(collectViolations(read, exists)).toEqual([]);
	});
	it("flags version drift and missing legacy alias", () => {
		const bad = { ...files, "website/src/pages/download.tsx": 'DOWNLOAD_VERSION = "0.1.11"' };
		const violations = collectViolations(
			(rel) => bad[rel] ?? "",
			() => false,
		);
		expect(violations.some((v) => v.includes("DOWNLOAD_VERSION"))).toBe(true);
		expect(violations.some((v) => v.includes("release notes"))).toBe(true);
	});
});
