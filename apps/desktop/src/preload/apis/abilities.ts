import type { IpcRenderer } from "electron";
import type { DesktopApi } from "../api.js";
import { onIpcEvent, onIpcVoidEvent } from "./helper.js";

export function createAbilitiesApi(ipc: IpcRenderer): Pick<DesktopApi, "abilities"> {
	return {
		abilities: {
			getLedger: () => ipc.invoke("centfox:abilities:get-ledger"),
			listLocalPresentations: () => ipc.invoke("centfox:abilities:list-local-presentations"),
			recordMcpInstall: (runtimeName, version, metadata) =>
				ipc.invoke("centfox:abilities:record-mcp-install", runtimeName, version, metadata),
			listOpenMarketplace: () => ipc.invoke("centfox:abilities:list-open-marketplace"),
			refreshOpenMarketplace: () => ipc.invoke("centfox:abilities:refresh-open-marketplace"),
			listOpenMarketplaces: () => ipc.invoke("centfox:abilities:list-open-marketplaces"),
			refreshOpenMarketplaces: () => ipc.invoke("centfox:abilities:refresh-open-marketplaces"),
			listMarketplaceSources: () => ipc.invoke("centfox:abilities:list-marketplace-sources"),
			addMarketplaceSource: (input) => ipc.invoke("centfox:abilities:add-marketplace-source", input),
			updateMarketplaceSource: (id, input) => ipc.invoke("centfox:abilities:update-marketplace-source", id, input),
			clearMarketplaceSourceCredential: (id) =>
				ipc.invoke("centfox:abilities:clear-marketplace-source-credential", id),
			removeMarketplaceSource: (id) => ipc.invoke("centfox:abilities:remove-marketplace-source", id),
			refreshMarketplaceSource: (id) => ipc.invoke("centfox:abilities:refresh-marketplace-source", id),
			onOpenMarketplacesUpdated: (handler) =>
				onIpcVoidEvent(ipc, "centfox:abilities:open-marketplaces-updated", handler),
			installOpenAbility: (type, slug, sourceId) =>
				ipc.invoke("centfox:abilities:install-open-ability", type, slug, sourceId),
			prepareOpenMcpAbility: (slug, sourceId) =>
				ipc.invoke("centfox:abilities:prepare-open-mcp-ability", slug, sourceId),
			onMcpRuntimeProgress: (handler) => onIpcEvent(ipc, "centfox:abilities:mcp-runtime-progress", handler),
			getOpenMcpSetupStatus: () => ipc.invoke("centfox:abilities:get-open-mcp-setup-status"),
			removeOpenMcpRuntime: (slug, sourceId) =>
				ipc.invoke("centfox:abilities:remove-open-mcp-runtime", slug, sourceId),
			listOfficialPlugins: (force, cachedOnly) =>
				ipc.invoke("centfox:abilities:list-official-plugins", force, cachedOnly),
			installOfficialPlugin: (id, version) => ipc.invoke("centfox:abilities:install-official-plugin", id, version),
		},
	};
}
