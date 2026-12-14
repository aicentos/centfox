import assert from "node:assert/strict";
import test from "node:test";
import {
	createOpenSourceBuildEnvironment,
	validateDesktopBuildEnvironment,
} from "./desktop-build-environment.mjs";
import { resolveMacSigningConfig } from "./mac-signing-config.mjs";

const commercialEnv = {
	CENTFOX_CLOUD_ENABLED: "true",
	CENTFOX_SERVER_URL: "https://api.example.com/api/v1",
	CENTFOX_UPDATE_PROVIDER: "generic",
	CENTFOX_UPDATE_URL: "https://dl.aicentos.com/app",
	CENTFOX_VENDOR_PLATFORM: "win32-x64",
};

const openSourceEnv = createOpenSourceBuildEnvironment({
	CENTFOX_VENDOR_PLATFORM: "linux-x64",
});

test("accepts a commercial Windows build with the default generic updater", () => {
	const config = validateDesktopBuildEnvironment({ env: commercialEnv, platform: "win32", arch: "x64" });
	assert.equal(config.edition, "commercial");
	assert.equal(config.updateConfig.provider, "generic");
	assert.deepEqual(config.platformTags, ["win32-x64"]);
});

test("creates deterministic open-source defaults while preserving fork overrides", () => {
	const env = createOpenSourceBuildEnvironment({
		CENTFOX_CLOUD_ENABLED: "true",
		CENTFOX_SERVER_URL: "https://commercial.example.com",
		CENTFOX_UPDATE_PROVIDER: "github",
		CENTFOX_UPDATE_GITHUB_OWNER: "example",
		CENTFOX_UPDATE_GITHUB_REPO: "example-desktop",
		CENTFOX_UPDATE_URL: "https://updates.example.com/desktop",
		CENTFOX_OPEN_MARKETPLACE_REPOSITORY: "example/marketplace",
	});
	assert.equal(env.CENTFOX_CLOUD_ENABLED, "false");
	assert.equal(env.CENTFOX_SERVER_URL, "");
	assert.equal(env.CENTFOX_UPDATE_PROVIDER, "github");
	assert.equal(env.CENTFOX_UPDATE_URL, "https://updates.example.com/desktop");
	assert.equal(env.CENTFOX_UPDATE_GITHUB_OWNER, "example");
	assert.equal(env.CENTFOX_OPEN_MARKETPLACE_REPOSITORY, "example/marketplace");
});

test("points the default open-source build at the Centfox GitHub release feed", () => {
	assert.equal(openSourceEnv.CENTFOX_UPDATE_PROVIDER, "github");
	assert.equal(openSourceEnv.CENTFOX_UPDATE_URL, undefined);
	assert.equal(openSourceEnv.CENTFOX_UPDATE_GITHUB_OWNER, "aicentos");
	assert.equal(openSourceEnv.CENTFOX_UPDATE_GITHUB_REPO, "centfox");
	const updateConfig = validateDesktopBuildEnvironment({
		env: openSourceEnv,
		platform: "linux",
		arch: "x64",
	}).updateConfig;
	assert.equal(updateConfig.provider, "github");
	assert.equal(updateConfig.owner, "aicentos");
	assert.equal(updateConfig.repo, "centfox");
});

test("accepts an open-source Linux build", () => {
	const config = validateDesktopBuildEnvironment({ env: openSourceEnv, platform: "linux", arch: "x64" });
	assert.equal(config.edition, "opensource");
	assert.equal(config.updateConfig.provider, "github");
	assert.deepEqual(config.platformTags, ["linux-x64"]);
});

test("lets an open-source build choose its own updater provider", () => {
	const github = {
		...openSourceEnv,
		CENTFOX_UPDATE_PROVIDER: "github",
		CENTFOX_UPDATE_GITHUB_OWNER: "example",
		CENTFOX_UPDATE_GITHUB_REPO: "desktop",
	};
	assert.equal(
		validateDesktopBuildEnvironment({ env: github, platform: "linux", arch: "x64" }).updateConfig.provider,
		"github",
	);
});

test("does not supply a hard-coded marketplace in open-source build environments", () => {
	assert.equal(createOpenSourceBuildEnvironment({}).CENTFOX_OPEN_MARKETPLACE_REPOSITORY, undefined);
	assert.equal(createOpenSourceBuildEnvironment({ CENTFOX_OPEN_MARKETPLACE_REPOSITORY: "" }).CENTFOX_OPEN_MARKETPLACE_REPOSITORY, "");
});

test("validates GitHub source overrides independently of the cloud edition", () => {
	for (const env of [commercialEnv, openSourceEnv]) {
		assert.doesNotThrow(() => validateDesktopBuildEnvironment({ env: { ...env, CENTFOX_OPEN_MARKETPLACE_REPOSITORY: "example/catalog" } }));
		assert.throws(() => validateDesktopBuildEnvironment({ env: { ...env, CENTFOX_OPEN_MARKETPLACE_REPOSITORY: "https://invalid.example/catalog" } }), /CENTFOX_OPEN_MARKETPLACE_REPOSITORY/);
		assert.doesNotThrow(() => validateDesktopBuildEnvironment({ env: { ...env, CENTFOX_OPEN_MARKETPLACE_REPOSITORY: "" } }));
	}
});

test("rejects an implicit edition and reports all independent problems", () => {
	assert.throws(
		() =>
			validateDesktopBuildEnvironment({
				env: {
					CENTFOX_POSTHOG_REPLAY_ENABLED: "yes",
					CENTFOX_SENTRY_TRACES_SAMPLE_RATE: "2",
					CENTFOX_VENDOR_PLATFORM: "win32-ia32",
				},
			}),
		(error) => {
			assert.match(error.message, /CENTFOX_CLOUD_ENABLED/);
			assert.match(error.message, /CENTFOX_POSTHOG_REPLAY_ENABLED/);
			assert.match(error.message, /CENTFOX_SENTRY_TRACES_SAMPLE_RATE/);
			assert.match(error.message, /win32-ia32/);
			return true;
		},
	);
});

test("rejects commercial and open-source configuration mixing", () => {
	assert.throws(
		() =>
			validateDesktopBuildEnvironment({
				env: { ...commercialEnv, CENTFOX_UPDATE_PROVIDER: "github", CENTFOX_UPDATE_GITHUB_OWNER: "x", CENTFOX_UPDATE_GITHUB_REPO: "y" },
			}),
		/commercial builds must use.*generic/,
	);
	assert.throws(
		() => validateDesktopBuildEnvironment({ env: { ...openSourceEnv, CENTFOX_SERVER_URL: "https://api.example.com" } }),
		/CENTFOX_SERVER_URL must be empty/,
	);
});

test("requires HTTPS service URLs for production builds", () => {
	assert.throws(
		() => validateDesktopBuildEnvironment({ env: { ...commercialEnv, CENTFOX_SERVER_URL: "http://api.example.com" } }),
		/CENTFOX_SERVER_URL must use https/,
	);
	assert.doesNotThrow(() =>
		validateDesktopBuildEnvironment({
			env: { ...commercialEnv, CENTFOX_SERVER_URL: "http://localhost:3000" },
			mode: "test",
		}),
	);
});

test("requires a secure production updater and valid GitHub coordinates", () => {
	assert.throws(
		() =>
			validateDesktopBuildEnvironment({
				env: { ...commercialEnv, CENTFOX_UPDATE_URL: "http://releases.example.com/desktop/stable" },
			}),
		/CENTFOX_UPDATE_URL must use https/,
	);
	assert.throws(
		() =>
			validateDesktopBuildEnvironment({
				env: {
					...openSourceEnv,
					CENTFOX_UPDATE_PROVIDER: "github",
					CENTFOX_UPDATE_GITHUB_OWNER: "invalid/owner",
					CENTFOX_UPDATE_GITHUB_REPO: "desktop",
				},
			}),
		/CENTFOX_UPDATE_GITHUB_OWNER/,
	);
});

test("rejects partial macOS signing credentials and supports signed local iteration", () => {
	assert.throws(() => resolveMacSigningConfig({ CSC_NAME: "Developer ID" }), /APPLE_TEAM_ID/);
	assert.deepEqual(
		resolveMacSigningConfig({
			CSC_NAME: "Developer ID",
			APPLE_TEAM_ID: "TEAM123",
			CENTFOX_SKIP_NOTARIZE: "1",
		}),
		{ enabled: true, notarize: false, teamId: "TEAM123" },
	);
});

test("requires notarization when macOS signature verification is mandatory", () => {
	assert.throws(
		() =>
			validateDesktopBuildEnvironment({
				env: {
					...openSourceEnv,
					CENTFOX_VENDOR_PLATFORM: "darwin-arm64",
					CSC_NAME: "Developer ID",
					APPLE_TEAM_ID: "TEAM123",
					CENTFOX_SKIP_NOTARIZE: "1",
					CENTFOX_REQUIRE_MAC_SIGNATURE: "1",
				},
				platform: "darwin",
				arch: "arm64",
			}),
		/requires macOS signing and notarization/,
	);
});

test("rejects incomplete Sentry source-map upload settings without exposing values", () => {
	assert.doesNotThrow(() =>
		validateDesktopBuildEnvironment({
			env: { ...commercialEnv, CENTFOX_SENTRY_DSN: "https://public-key@sentry.example.com/1" },
		}),
	);
	assert.throws(
		() =>
			validateDesktopBuildEnvironment({
				env: { ...commercialEnv, CENTFOX_SENTRY_AUTH_TOKEN: "do-not-print" },
			}),
		(error) => {
			assert.match(error.message, /CENTFOX_SENTRY_ORG/);
			assert.doesNotMatch(error.message, /do-not-print/);
			return true;
		},
	);
});
