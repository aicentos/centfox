import assert from "node:assert/strict";
import test from "node:test";
import { resolveUpdatePublishConfig } from "./resolve-update-publish-config.mjs";

test("defaults packaged builds to the Centfox GitHub release feed", () => {
	assert.deepEqual(resolveUpdatePublishConfig({}), {
		provider: "github",
		owner: "aicentos",
		repo: "centfox",
		releaseType: "release",
	});
});

test("allows an explicit update URL to override the stable default", () => {
	assert.deepEqual(
		resolveUpdatePublishConfig({
			CENTFOX_UPDATE_PROVIDER: "generic",
			CENTFOX_UPDATE_URL: "https://releases.example.com/desktop/test/",
		}),
		{
			provider: "generic",
			url: "https://releases.example.com/desktop/test",
			useMultipleRangeRequest: true,
		},
	);
});

test("rejects a package without an update provider", () => {
	assert.throws(
		() => resolveUpdatePublishConfig({ CENTFOX_UPDATE_PROVIDER: "none" }),
		/expected generic or github/,
	);
});

test("generic provider requires an explicit update URL", () => {
	assert.throws(
		() => resolveUpdatePublishConfig({ CENTFOX_UPDATE_PROVIDER: "generic" }),
		/CENTFOX_UPDATE_URL is required/,
	);
});
