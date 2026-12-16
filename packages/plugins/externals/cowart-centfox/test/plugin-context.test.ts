import type { PluginContext } from "@centfox-org/plugin-sdk";
import { describe, expect, it } from "vitest";
import { getPluginContext, setPluginContext } from "../src/pluginContext";

describe("plugin context holder", () => {
	it("starts empty and stores the host context", () => {
		expect(getPluginContext()).toBeNull();
		const context = { pluginId: "cowart-centfox" } as PluginContext;
		setPluginContext(context);
		expect(getPluginContext()).toBe(context);
	});
});
