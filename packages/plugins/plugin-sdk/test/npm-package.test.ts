import { describe, expect, it } from "vitest";
import { parseCentfoxNpmPluginPackage } from "../src/npm-package.js";

const validPackage = {
	name: "@example/centfox-plugin-demo",
	version: "1.2.3",
	centfox: {
		schemaVersion: 1,
		type: "desktop-plugin",
		pluginId: "demo",
		archive: "release/centfox-plugin.centfoxpkg",
	},
};

describe("parseCentfoxNpmPluginPackage", () => {
	it("parses a valid npm plugin distribution envelope", () => {
		expect(parseCentfoxNpmPluginPackage(validPackage)).toEqual(validPackage);
	});

	it("rejects archive paths that escape the npm package", () => {
		expect(() =>
			parseCentfoxNpmPluginPackage({
				...validPackage,
				centfox: { ...validPackage.centfox, archive: "../plugin.zip" },
			}),
		).toThrow("npm archive");
	});

	it("rejects unsupported metadata versions and extra fields", () => {
		expect(() =>
			parseCentfoxNpmPluginPackage({
				...validPackage,
				centfox: { ...validPackage.centfox, schemaVersion: 2 },
			}),
		).toThrow("schema version 1");
		expect(() =>
			parseCentfoxNpmPluginPackage({
				...validPackage,
				centfox: { ...validPackage.centfox, unexpected: true },
			}),
		).toThrow("schema version 1");
	});
});
