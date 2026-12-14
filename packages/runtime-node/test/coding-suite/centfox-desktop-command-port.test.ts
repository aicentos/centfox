import nodePath from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createNodeCentfoxDesktopCommandPort } from "../../src/coding/host/centfox-desktop-command-port.js";
import { NodeCommandProcessAbortedError } from "../../src/coding/host/command-process.js";
import { type CommandProcessPort, DesktopCommandAbortedError } from "../../src/coding/shared/desktop-command.js";

describe("Node Centfox Desktop command port", () => {
	it("prefers the explicit environment executable without reading configuration", async () => {
		const readTextFile = vi.fn<() => Promise<string>>();
		const port = createNodeCentfoxDesktopCommandPort({
			environment: { CENTFOX_DESKTOP_EXE: "C:\\tools\\Centfox.exe" },
			fileExists: async (filePath) => filePath === "C:\\tools\\Centfox.exe",
			readTextFile,
		});

		await expect(port.locate()).resolves.toEqual({ path: "C:\\tools\\Centfox.exe" });
		expect(readTextFile).not.toHaveBeenCalled();
	});

	it("uses a valid configured executable before platform defaults", async () => {
		const requestedFiles: string[] = [];
		const port = createNodeCentfoxDesktopCommandPort({
			platform: "linux",
			environment: {},
			centfoxHomePath: "/home/test/.centfox",
			fileExists: async (filePath) => filePath === "/opt/centfox/Centfox",
			readTextFile: async (filePath) => {
				requestedFiles.push(filePath);
				return JSON.stringify({ centfoxAppPath: "/opt/centfox/Centfox", ignored: true });
			},
		});

		await expect(port.locate()).resolves.toEqual({ path: "/opt/centfox/Centfox" });
		expect(requestedFiles).toEqual([nodePath.join("/home/test/.centfox", "desktop-config.json")]);
	});

	it("reports a stale configured path when a default executable is available", async () => {
		const port = createNodeCentfoxDesktopCommandPort({
			platform: "darwin",
			environment: {},
			centfoxHomePath: "/home/test/.centfox",
			fileExists: async (filePath) => filePath === "/Applications/Centfox.app/Contents/MacOS/Centfox",
			readTextFile: async () => JSON.stringify({ centfoxAppPath: "/old/Centfox" }),
		});

		await expect(port.locate()).resolves.toEqual({
			path: "/Applications/Centfox.app/Contents/MacOS/Centfox",
			staleConfiguredPath: "/old/Centfox",
		});
	});

	it("includes a stale configured path when no executable can be found", async () => {
		const port = createNodeCentfoxDesktopCommandPort({
			platform: "linux",
			environment: {},
			centfoxHomePath: "/home/test/.centfox",
			fileExists: async () => false,
			readTextFile: async () => JSON.stringify({ centfoxAppPath: "/old/Centfox" }),
		});

		await expect(port.locate()).rejects.toThrow("Configured centfoxAppPath is stale: /old/Centfox");
	});

	it("maps Node process cancellation to the platform-neutral command error", async () => {
		const commandProcess: CommandProcessPort = {
			async run() {
				throw new NodeCommandProcessAbortedError();
			},
		};
		const port = createNodeCentfoxDesktopCommandPort({ commandProcess });

		await expect(port.run("Centfox", [], { timeoutMs: 1 })).rejects.toBeInstanceOf(DesktopCommandAbortedError);
	});
});
