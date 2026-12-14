/** Minimal host bridge types for trusted plugins. */
interface CentfoxPluginDevWatchState {
	projectDir: string;
	entryUrl?: string;
	origin?: string;
	status: "starting" | "running" | "error";
	error?: string;
}

interface CentfoxPluginsChangedEvent {
	pluginIds?: string[];
	reload?: boolean;
	reason?: "dev-ready" | "dev-update" | "dev-status";
}

interface CentfoxPluginsApi {
	list(): Promise<
		Array<{
			id: string;
			name: string;
			version: string;
			enabled: boolean;
			source: string;
			rootPath?: string;
			permissions?: string[];
			grantedPermissions?: string[];
			devWatch?: CentfoxPluginDevWatchState;
		}>
	>;
	installFromArchive(
		buffer: ArrayBuffer,
		options?: { grantedPermissions?: string[]; enable?: boolean; source?: "archive" | "remote" },
	): Promise<{ id: string; name: string; version: string }>;
	installFromPath(
		path: string,
		options?: {
			initiator?: "plugin-workbench";
			grantedPermissions?: string[];
			enable?: boolean;
		},
	): Promise<{ id: string; name: string; version: string }>;
	uninstall(id: string): Promise<void>;
	reload(id: string): Promise<unknown>;
	startDevWatch(id: string, projectDir: string): Promise<unknown>;
	stopDevWatch(id: string): Promise<void>;
	setEnabled(id: string, enabled: boolean): Promise<unknown>;
	grantPermissions(id: string, permissions: string[]): Promise<unknown>;
	onPluginsChanged(listener: (event?: CentfoxPluginsChangedEvent) => void): () => void;
	registerModeGate(pluginId: string): Promise<void>;
	setContributionMode(pluginId: string, active: boolean): Promise<void>;
}

interface CentfoxFsApi {
	readDir(path: string): Promise<Array<{ name: string; isDirectory: boolean }>>;
	readFile(path: string): Promise<{ content: string; encoding: string }>;
	writeFile(path: string, content: string, encoding?: string): Promise<void>;
	stat(path: string): Promise<{ size: number } | null>;
}

interface CentfoxDialogSaveCopyOptions {
	defaultFileName?: string;
	title?: string;
	filters?: Array<{ name: string; extensions: string[] }>;
}

interface CentfoxDialogApi {
	/** Native save dialog that copies an existing file; null if cancelled. */
	saveCopy(sourcePath: string, options?: CentfoxDialogSaveCopyOptions): Promise<string | null>;
}

interface Window {
	centfox: {
		plugins: CentfoxPluginsApi;
		fs: CentfoxFsApi;
		dialog: CentfoxDialogApi;
	};
}
