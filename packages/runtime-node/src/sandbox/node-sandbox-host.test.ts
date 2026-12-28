import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import type { SandboxShellGrant } from "@centfox/runtime-core/sandbox";
import type { ForegroundCommandOperations } from "@centfox/runtime-tools";
import { afterEach, describe, expect, it, vi } from "vitest";
import { shellInstallReadRoots } from "./commands/windows-host.js";
import { buildWindowsSandboxPolicy } from "./commands/windows-policy.js";
import { findLinuxBubblewrapBinary, resolveLinuxBubblewrapPath } from "./executables.js";
import { createNodeSandboxHost } from "./node-sandbox-host.js";
import { clearSessionGrants, getSandboxShellGrant } from "./sandbox-permissions.js";

const TEST_SESSION_ID = "node-sandbox-host-test";

afterEach(() => clearSessionGrants(TEST_SESSION_ID));

describe("Node sandbox host", () => {
	it.each(["win32", "linux", "darwin"] as const)(
		"selects the %s host without resolving platform binaries when operations are injected",
		(platform) => {
			const operations = createOperations();
			const host = createNodeSandboxHost({ platform, commandOperations: operations });

			expect(host?.platform).toBe(platform);
			expect(host?.commandOperations).toBe(operations);
		},
	);

	it("does not claim unsupported Node platforms", () => {
		expect(createNodeSandboxHost({ platform: "aix", commandOperations: createOperations() })).toBeUndefined();
	});

	it("selects configured, bundled and system Bubblewrap without an external which command", async () => {
		const root = await mkdtemp(join(tmpdir(), "centfox-sandbox-binaries-"));
		const cwd = vi.spyOn(process, "cwd").mockReturnValue(root);
		try {
			const bin = join(root, "bin");
			await mkdir(bin);
			await mkdir(join(root, "bwrap"));
			const system = join(bin, "bwrap");
			const bundledPath = join(root, "bundled");
			await writeFile(system, "", { mode: 0o755 });
			await writeFile(bundledPath, "", { mode: 0o755 });
			vi.stubEnv("PATH", [root, bin].join(delimiter));
			vi.stubEnv("CENTFOX_LINUX_BWRAP_PATH", "");

			expect(resolveLinuxBubblewrapPath()).toBe(system);
			expect(findLinuxBubblewrapBinary({ bundledPath })).toEqual({ path: bundledPath, backend: "bundled-bwrap" });

			vi.stubEnv("CENTFOX_LINUX_BWRAP_PATH", "bwrap");
			expect(findLinuxBubblewrapBinary({ bundledPath })).toEqual({ path: system, backend: "system-bwrap" });
			vi.stubEnv("PATH", bin);
			expect(resolveLinuxBubblewrapPath("./bundled")).toBe(bundledPath);
			expect(() => resolveLinuxBubblewrapPath("bundled")).toThrow("Linux sandbox requires bubblewrap");
		} finally {
			cwd.mockRestore();
			vi.unstubAllEnvs();
			await rm(root, { recursive: true, force: true });
		}
	});

	it("resolves workspace boundaries and propagates shell grants through the Node context", async () => {
		const workspace = await mkdtemp(join(tmpdir(), "centfox-node-sandbox-workspace-"));
		const outside = await mkdtemp(join(tmpdir(), "centfox-node-sandbox-outside-"));
		try {
			const host = createNodeSandboxHost({ platform: "win32", commandOperations: createOperations() });
			if (!host) throw new Error("Missing Node sandbox host");
			const insideAccess = await host.resolveWorkspacePathAccess(join(workspace, "missing.txt"), workspace);
			const outsideAccess = await host.resolveWorkspacePathAccess(join(outside, "missing.txt"), workspace);
			expect(insideAccess.allowed).toBe(true);
			expect(outsideAccess.allowed).toBe(false);

			const grant: SandboxShellGrant = { allowReadRoots: [outside], allowWriteRoots: [outside] };
			await host.runWithShellGrant(workspace, grant, async () => {
				expect(getSandboxShellGrant(workspace)).toEqual(grant);
			});
			expect(getSandboxShellGrant(workspace)).toBeUndefined();
		} finally {
			await rm(workspace, { recursive: true, force: true });
			await rm(outside, { recursive: true, force: true });
		}
	});

	it("rejects a recursive search root that contains a deny path, but not a narrower root beside it", async () => {
		const parent = await realpath(await mkdtemp(join(tmpdir(), "centfox-sandbox-search-")));
		const home = join(parent, "home");
		// homedir 经符号链接给出时 deny 根是字面路径，而调用方传的搜索根是 realpath 边界。
		const homeAlias = join(parent, "home-alias");
		await mkdir(join(home, ".ssh"), { recursive: true });
		await mkdir(join(home, "project", "src"), { recursive: true });
		await symlink(home, homeAlias);
		vi.stubEnv("HOME", homeAlias);
		vi.stubEnv("USERPROFILE", homeAlias);
		try {
			const host = createNodeSandboxHost({ platform: "linux", commandOperations: createOperations() });
			if (!host) throw new Error("Missing Node sandbox host");

			// 根就是 home（内含 .ssh）或 home 的祖先，递归都会扫进 deny 路径。
			expect(() => host.assertSearchRootNotDenied(home, "grep")).toThrow("Search a narrower directory");
			expect(() => host.assertSearchRootNotDenied(parent, "glob")).toThrow("Search a narrower directory");
			// 根本身就在 deny 路径里时仍是直接拒绝。
			expect(() => host.assertSearchRootNotDenied(join(home, ".ssh"), "grep")).toThrow("Access denied by sandbox");
			// deny 路径旁边的项目目录不受影响。
			expect(() => host.assertSearchRootNotDenied(join(home, "project"), "grep")).not.toThrow();
			expect(() => host.assertSearchRootNotDenied(join(home, "project", "src"), "glob")).not.toThrow();
		} finally {
			vi.unstubAllEnvs();
			await rm(parent, { recursive: true, force: true });
		}
	});

	it("builds a closed-network Windows policy from host paths and an explicit grant", () => {
		const cwd = resolve("C:/workspace");
		const tempRoot = resolve("C:/temp/sandbox");
		const grantRoot = resolve("C:/shared/output");
		const policy = buildWindowsSandboxPolicy({
			cwd,
			tempRoot,
			shellCommandPath: resolve("C:/Windows/System32/WindowsPowerShell/v1.0/powershell.exe"),
			grant: { allowReadRoots: [grantRoot], allowWriteRoots: [grantRoot] },
			env: { SystemRoot: resolve("C:/Windows"), APPDATA: resolve("C:/Users/test/AppData/Roaming") },
		});

		expect(policy.allowNetwork).toBe(false);
		expect(policy.allowReadRoots).toEqual(expect.arrayContaining([cwd, tempRoot, grantRoot]));
		expect(policy.allowWriteRoots).toEqual(expect.arrayContaining([cwd, tempRoot, grantRoot]));
		expect(policy.denyReadRoots).toContain(resolve("C:/Users/test/AppData/Roaming/Centfox"));
		expect(policy.denyWriteRoots).toEqual(policy.denyReadRoots);
		expect(policy.allowReadRoots).toContain(
			dirname(resolve("C:/Windows/System32/WindowsPowerShell/v1.0/powershell.exe")),
		);
	});

	it("adds the shell's own install roots to the Windows read allow-list", () => {
		const extra = resolve("C:/Program Files/Git");
		const policy = buildWindowsSandboxPolicy({
			cwd: resolve("C:/workspace"),
			tempRoot: resolve("C:/temp/sandbox"),
			shellCommandPath: resolve("C:/Program Files/Git/bin/bash.exe"),
			env: { SystemRoot: resolve("C:/Windows") },
			extraReadRoots: [extra],
		});

		expect(policy.allowReadRoots).toContain(extra);
	});

	it("Git Bash needs its install root readable; other shells need nothing extra", () => {
		// bin\bash.exe 只是入口，MSYS 运行时在安装根的 usr\bin；只放开 bin 会让子进程加载 DLL 失败。
		const gitBash = resolve("C:/Program Files/Git/bin/bash.exe");
		expect(shellInstallReadRoots(gitBash)).toEqual([dirname(gitBash), dirname(dirname(gitBash))]);
		expect(shellInstallReadRoots(resolve("C:/Windows/System32/WindowsPowerShell/v1.0/powershell.exe"))).toEqual([]);
		expect(shellInstallReadRoots(resolve("C:/Windows/System32/cmd.exe"))).toEqual([]);
	});
});

function createOperations(): ForegroundCommandOperations {
	return {
		async exec() {
			return { exitCode: 0 };
		},
	};
}
