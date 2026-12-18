import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { agent } from "../src/index.js";

const execFileAsync = promisify(execFile);
const skillDirectory = new URL("./fixtures/centfox-skill/", import.meta.url);

describe("Centfox Skill distribution", () => {
	it("embeds Centfox's checked-in factory icon for the Magpie Agent identity", async () => {
		const icon = await readFile(new URL("../assets/centfox-icon.png", import.meta.url));
		const manifest = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8")) as {
			name: string;
			magpie: { agent: string; icon: string; summary: { en: string; zh: string } };
			keywords: string[];
		};

		expect(agent.icon).toBe(`data:image/png;base64,${icon.toString("base64")}`);
		expect(manifest.name).toBe("magpie-centfox");
		expect(manifest.magpie.agent).toBe("./dist/index.js");
		expect(manifest.magpie.icon).toBe(agent.icon);
		expect(manifest.keywords).toEqual(expect.arrayContaining(["magpie", "magpie-agent", "magpie-plugin"]));
		// Host fallback for the Agents-page Details view.
		expect(manifest.magpie.summary.en).toContain("Centfox Desktop");
		expect(manifest.magpie.summary.zh).toContain("Centfox");
	});

	it("declares Centfox's dedicated Skills directory", () => {
		expect(agent.library.instructions).toBe("~/.centfox/agent/AGENTS.md");
		expect(agent.library.mcp).toBe("~/.centfox/agent/mcp.json");
		expect(agent.library.skills).toBe("~/.centfox/skills");
		expect(agent.library.skills).not.toContain(".agents/skills");
		expect(agent.library.skills).not.toContain("agent/skills");
	});

	it("provides a discoverable Skill with a relative resource and script", async () => {
		const skill = await readFile(new URL("SKILL.md", skillDirectory), "utf8");
		const payload = await readFile(new URL("references/payload.txt", skillDirectory), "utf8");
		const script = new URL("scripts/read-payload.mjs", skillDirectory);

		expect(skill).toContain("name: centfox-resource-probe");
		expect(skill).toContain("description: Read the attached resource");
		expect(skill).toContain("references/payload.txt");
		expect(payload.trim()).toBe("attached-resource");

		const { stdout } = await execFileAsync(process.execPath, [fileURLToPath(script)]);
		expect(stdout.trim()).toBe("skill-resource-ok:attached-resource");
	});
});
