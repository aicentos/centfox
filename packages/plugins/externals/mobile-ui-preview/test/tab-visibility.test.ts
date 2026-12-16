import type { PluginFileExplorerEntry } from "@centfox-org/plugin-sdk";
import { describe, expect, it } from "vitest";
import { DEVICE_PRESETS } from "../src/devices";
import { isHtmlFile, selectionHasHtmlFile } from "../src/tab-visibility";

describe("mobile preview tab visibility", () => {
	it("recognizes html files case-insensitively", () => {
		expect(isHtmlFile("index.html")).toBe(true);
		expect(isHtmlFile("page.HTM")).toBe(true);
		expect(isHtmlFile("style.css")).toBe(false);
	});

	it("shows the tab only when a selected file (not directory) is html", () => {
		const entry = (name: string, isDirectory: boolean) => ({ name, isDirectory }) as PluginFileExplorerEntry;
		expect(selectionHasHtmlFile([entry("a.css", false), entry("index.html", false)])).toBe(true);
		expect(selectionHasHtmlFile([entry("index.html", true)])).toBe(false);
		expect(selectionHasHtmlFile([])).toBe(false);
	});

	it("keeps device preset ids unique with positive widths", () => {
		const ids = DEVICE_PRESETS.map((preset) => preset.id);
		expect(new Set(ids).size).toBe(ids.length);
		expect(DEVICE_PRESETS.every((preset) => preset.width > 0)).toBe(true);
	});
});
