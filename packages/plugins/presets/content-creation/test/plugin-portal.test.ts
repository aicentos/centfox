// @vitest-environment jsdom

import { afterEach, describe, expect, it } from "vitest";
import { getPluginPortalTarget } from "../src/canvas/plugin-portal";

describe("getPluginPortalTarget", () => {
	afterEach(() => {
		document.body.innerHTML = "";
	});

	it("returns the plugin-scoped root when present", () => {
		const root = document.createElement("div");
		root.setAttribute("data-centfox-plugin-root", "content-creation");
		document.body.appendChild(root);
		expect(getPluginPortalTarget()).toBe(root);
	});

	it("returns null when no plugin root exists so callers render inline", () => {
		expect(getPluginPortalTarget()).toBeNull();
	});
});
