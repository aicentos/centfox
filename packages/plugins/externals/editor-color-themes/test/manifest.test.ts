import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const packageRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

interface PluginManifest {
	id: string;
	themes?: Array<{ id: string; path: string }>;
	backgrounds?: Array<{ image: { light: string; dark: string } }>;
	ornaments?: Array<{ image: string }>;
}

const manifest = JSON.parse(readFileSync(join(packageRoot, "plugin.json"), "utf8")) as PluginManifest;

describe("theme plugin manifest", () => {
	it("declares themes whose files exist and define light or dark tokens", () => {
		expect(manifest.id).toBeTruthy();
		expect(manifest.themes?.length).toBeGreaterThan(0);
		const ids = new Set<string>();
		for (const theme of manifest.themes ?? []) {
			expect(ids.has(theme.id)).toBe(false);
			ids.add(theme.id);
			const themePath = join(packageRoot, theme.path);
			expect(existsSync(themePath), theme.path).toBe(true);
			const tokens = JSON.parse(readFileSync(themePath, "utf8")) as Record<string, unknown>;
			expect(Object.keys(tokens).some((key) => key === "light" || key === "dark")).toBe(true);
		}
	});

	it("references only existing background and ornament images", () => {
		for (const background of manifest.backgrounds ?? []) {
			expect(existsSync(join(packageRoot, background.image.light))).toBe(true);
			expect(existsSync(join(packageRoot, background.image.dark))).toBe(true);
		}
		for (const ornament of manifest.ornaments ?? []) {
			expect(existsSync(join(packageRoot, ornament.image))).toBe(true);
		}
	});
});
