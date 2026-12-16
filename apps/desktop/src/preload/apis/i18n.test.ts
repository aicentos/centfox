import type { IpcRenderer } from "electron";
import { describe, expect, it } from "vitest";
import { createI18nApi } from "./i18n.js";

function createFakeIpc(sendSyncReturn: unknown) {
	const syncChannels: string[] = [];
	const ipc = {
		sendSync: (channel: string) => {
			syncChannels.push(channel);
			return sendSyncReturn;
		},
		invoke: async () => undefined,
		on: () => undefined,
		removeListener: () => undefined,
	} as unknown as IpcRenderer;
	return { ipc, syncChannels };
}

describe("createI18nApi", () => {
	it("reads initial language and preference from argv without calling sendSync", () => {
		const { ipc, syncChannels } = createFakeIpc({ preference: "zh", language: "zh" });

		const { i18n } = createI18nApi(ipc, ["/path/to/electron", "--centfox-lang=en", "--centfox-lang-pref=system"]);

		expect(syncChannels).toEqual([]);
		expect(i18n.initialState).toEqual({ preference: "system", language: "en" });
		expect(i18n.initialLanguage).toBe("en");
		expect(i18n.initialLanguagePreference).toBe("system");
	});

	it("accepts --centfox-lang alone without calling sendSync", () => {
		const { ipc, syncChannels } = createFakeIpc({ preference: "en", language: "en" });

		const { i18n } = createI18nApi(ipc, ["--centfox-lang=zh"]);

		expect(syncChannels).toEqual([]);
		expect(i18n.initialState).toEqual({ preference: "zh", language: "zh" });
	});

	it("falls back to ipc.sendSync when --centfox-lang is missing or invalid", () => {
		const missing = createFakeIpc({ preference: "system", language: "zh" });
		expect(createI18nApi(missing.ipc, ["/path/to/electron"]).i18n.initialState).toEqual({
			preference: "system",
			language: "zh",
		});
		expect(missing.syncChannels).toEqual(["centfox:i18n:get-initial-language"]);

		const invalid = createFakeIpc({ preference: "en", language: "en" });
		expect(createI18nApi(invalid.ipc, ["--centfox-lang=fr"]).i18n.initialState).toEqual({
			preference: "en",
			language: "en",
		});
		expect(invalid.syncChannels).toEqual(["centfox:i18n:get-initial-language"]);
	});
});
