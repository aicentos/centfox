export const CENTFOX_PLUGIN_DEV_PROTOCOL_VERSION = 1;

export type CentfoxPluginDevEvent =
	| {
			type: "ready";
			protocolVersion: typeof CENTFOX_PLUGIN_DEV_PROTOCOL_VERSION;
			pluginId: string;
			entryUrl: string;
			origin: string;
		}
	| {
			type: "update";
			pluginId: string;
			reason: "entry" | "full-reload" | "resource";
			path?: string;
			triggeredBy?: string;
		}
	| {
			type: "error";
			pluginId?: string;
			message: string;
		};

type CentfoxPluginDevEventListener = (event: CentfoxPluginDevEvent) => void;

let listener: CentfoxPluginDevEventListener | undefined;

export function setCentfoxPluginDevEventListener(nextListener: CentfoxPluginDevEventListener | undefined): void {
	listener = nextListener;
}

export function emitCentfoxPluginDevEvent(event: CentfoxPluginDevEvent): void {
	listener?.(event);
}
