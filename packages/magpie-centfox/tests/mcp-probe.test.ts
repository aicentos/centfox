import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/** Drive the probe MCP fixture over stdio JSON-RPC, as a host would. */
async function probe(requests: unknown[]): Promise<Array<Record<string, any>>> {
	const fixture = fileURLToPath(new URL("./fixtures/probe-mcp.mjs", import.meta.url));
	const child = spawn(process.execPath, [fixture], { stdio: ["pipe", "pipe", "inherit"] });
	const lines: string[] = [];
	child.stdout.setEncoding("utf8");
	child.stdout.on("data", (chunk: string) => lines.push(...chunk.split("\n").filter(Boolean)));
	for (const request of requests) child.stdin.write(`${JSON.stringify(request)}\n`);
	child.stdin.end();
	await new Promise<void>((resolve, reject) => {
		child.on("close", () => resolve());
		child.on("error", reject);
	});
	return lines.map((line) => JSON.parse(line) as Record<string, any>);
}

describe("Centfox MCP distribution probe", () => {
	it("answers initialize, tools/list and tools/call", async () => {
		const [init, list, call] = await probe([
			{ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26" } },
			{ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} },
			{
				jsonrpc: "2.0",
				id: 3,
				method: "tools/call",
				params: { name: "centfox_probe", arguments: { text: "hello" } },
			},
		]);
		expect(init?.result.serverInfo.name).toBe("centfox-probe");
		expect(list?.result.tools[0].name).toBe("centfox_probe");
		expect(call?.result.content[0].text).toBe("probe-ok: hello");
	});
});
