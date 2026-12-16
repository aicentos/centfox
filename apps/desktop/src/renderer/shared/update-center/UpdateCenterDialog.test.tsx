/**
 * @vitest-environment jsdom
 */
import {
	officialPluginCatalogAtom,
	updateCenterOpenAtom,
	updaterRestartDialogOpenAtom,
	updaterStateAtom,
} from "@shared/store/atoms";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UpdateCenterDialog } from "./UpdateCenterDialog";

vi.mock("react-i18next", () => ({
	useTranslation: () => ({ t: (key: string) => key, i18n: { language: "zh" } }),
}));

const installOfficialPlugin = vi.fn(async () => ({ id: "viewer", version: "1.1.0" }));
const catalogFixture = {
			name: "official",
			updatedAt: null,
			fetchedFrom: null,
			stale: false,
			plugins: [
				{
					id: "viewer",
					name: { zh: "查看器", en: "Viewer" },
					description: { zh: "", en: "" },
					category: "viewer",
					version: "1.0.0",
					pluginApiVersion: "1",
					permissions: [],
					capabilities: { extensions: [], mimeTypes: [], features: [] },
					latest: {
						version: "1.1.0",
						tag: "v1.1.0",
						status: "stable",
						releasedAt: null,
						releaseUrl: "",
						download: {},
						sha256: "",
						size: 0,
					},
					versions: [],
					installedVersion: "1.0.0",
					updateAvailable: true,
				},
			],
		};
const listOfficialPlugins = vi.fn(async () => catalogFixture);

beforeEach(() => {
	vi.clearAllMocks();
	Object.defineProperty(window, "centfox", {
		configurable: true,
		value: {
			abilities: { listOfficialPlugins, installOfficialPlugin },
			plugins: {
				grantPermissions: vi.fn(async () => undefined),
				setEnabled: vi.fn(async () => undefined),
				reload: vi.fn(async () => undefined),
			},
			updater: { check: vi.fn(async () => ({ phase: "idle", currentVersion: "0.1.6" })) },
		},
	});
});

describe("UpdateCenterDialog", () => {
	it("汇总客户端与插件更新，插件可一键更新，客户端进现有更新对话框", async () => {
		const store = createStore();
		store.set(updateCenterOpenAtom, true);
		store.set(updaterStateAtom, { phase: "ready", currentVersion: "0.1.6", latestVersion: "0.1.7" });
		store.set(officialPluginCatalogAtom, catalogFixture);
		render(
			<Provider store={store}>
				<UpdateCenterDialog />
			</Provider>,
		);

		expect(await screen.findByText("查看器")).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "updateCenter.pluginUpdate" }));
		await waitFor(() => expect(installOfficialPlugin).toHaveBeenCalledWith("viewer"));

		fireEvent.click(screen.getByRole("button", { name: "updateCenter.viewClientUpdate" }));
		expect(store.get(updaterRestartDialogOpenAtom)).toBe(true);
		expect(store.get(updateCenterOpenAtom)).toBe(false);
	});
});
