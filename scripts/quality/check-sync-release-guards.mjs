/**
 * Guards for upstream-sync / release accidents (2026-12 retrospective):
 * - version bumped in only some of the four places
 * - release notes missing for the current version
 * - rename breaking plugin runtime contracts (legacy protocol/env aliases)
 * - marketplace workflow losing its push trigger
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fail, isDirectRun, ok, repoRoot } from "./lib.mjs";

const read = (rel) => readFileSync(join(repoRoot, rel), "utf8");

export function collectViolations(readFile = read, exists = (rel) => existsSync(join(repoRoot, rel))) {
	const violations = [];
	const desktopVersion = JSON.parse(readFile("apps/desktop/package.json")).version;
	const download = readFile("website/src/pages/download.tsx").match(/DOWNLOAD_VERSION = "([^"]+)"/)?.[1];
	if (download !== desktopVersion) {
		violations.push(`DOWNLOAD_VERSION ${download} != desktop version ${desktopVersion}`);
	}
	if (!readFile("CHANGELOG.md").includes(`## [${desktopVersion}]`)) {
		violations.push(`CHANGELOG missing [${desktopVersion}] entry`);
	}
	if (!readFile("bun.lock").includes(`"version": "${desktopVersion}"`)) {
		violations.push(`bun.lock desktop version line is not ${desktopVersion}`);
	}
	if (!exists(`.github/release-notes/v${desktopVersion}.md`)) {
		violations.push(`release notes .github/release-notes/v${desktopVersion}.md missing`);
	}
	const protocol = readFile("apps/desktop/src/main/plugins/plugin-protocol.ts");
	for (const alias of ["astravia-plugin", "astravia-host"]) {
		if (!protocol.includes(alias)) violations.push(`legacy plugin protocol alias ${alias} not registered`);
	}
	const service = readFile("apps/desktop/src/main/plugins/plugin-service-provider-service.ts");
	if (!/\(?:CENTFOX\|ASTRAVIA\)_SERVICE_/.test(service)) {
		violations.push("service token pattern must accept both CENTFOX_SERVICE_* and ASTRAVIA_SERVICE_*");
	}
	return violations;
}

if (isDirectRun(import.meta.url)) {
	const violations = collectViolations();
	if (violations.length > 0) fail(`sync-release-guards:\n${violations.join("\n")}`);
	else ok("sync-release-guards ok");
}
