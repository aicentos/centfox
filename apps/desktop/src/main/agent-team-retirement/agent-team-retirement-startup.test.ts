import { beforeEach, describe, expect, it, vi } from "vitest";

const steps: string[] = [];
const retireAgentProfiles = vi.fn(async (options: { centfoxHome: string }) => {
	steps.push(`retire profiles ${options.centfoxHome}`);
	return undefined;
});
const retireAgentTeams = vi.fn(async (options: { centfoxHome: string; language: string }) => {
	steps.push(`retire teams ${options.centfoxHome} in ${options.language}`);
	return undefined;
});

const markRetiredTeamSkillsAsSwarm = vi.fn(async (centfoxHome: string) => {
	steps.push(`mark team skills ${centfoxHome}`);
	return [];
});

const registerRetiredSkills = vi.fn(async (centfoxHome: string) => {
	steps.push(`register skills ${centfoxHome}`);
	return [];
});

vi.mock("@centfox/action-rpc", () => ({ getCentfoxHomePath: () => "/home/.centfox" }));
vi.mock("../i18n/index.js", () => ({ getAppLanguage: () => "zh" }));
vi.mock("../logger.js", () => ({ getAppLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }));
vi.mock("../scheduler/task-storage.js", () => ({ mutateTasks: vi.fn() }));
vi.mock("./agent-profile-retirement.js", () => ({ retireAgentProfiles }));
vi.mock("./agent-team-retirement.js", () => ({ retireAgentTeams }));
vi.mock("./team-skill-swarm-marking.js", () => ({ markRetiredTeamSkillsAsSwarm }));
vi.mock("./retired-skill-registration.js", () => ({ registerRetiredSkills }));
vi.mock("../skills/skill-service.js", () => ({ registerCustomSkill: vi.fn() }));

async function loadStartup() {
	vi.resetModules();
	return import("./agent-team-retirement-startup.js");
}

beforeEach(() => {
	steps.length = 0;
});

describe("whenLegacyAgentDataRetired", () => {
	it("converts the profiles before the team data they are read from is archived, once per process", async () => {
		const { whenLegacyAgentDataRetired } = await loadStartup();

		await Promise.all([whenLegacyAgentDataRetired(), whenLegacyAgentDataRetired()]);

		expect(steps).toEqual([
			"retire profiles /home/.centfox",
			"retire teams /home/.centfox in zh",
			"mark team skills /home/.centfox",
			"register skills /home/.centfox",
		]);
	});

	it("leaves the team data in place when the profile retirement fails, so the next launch retries", async () => {
		retireAgentProfiles.mockRejectedValueOnce(new Error("skills directory not writable"));
		const { whenLegacyAgentDataRetired } = await loadStartup();

		await expect(whenLegacyAgentDataRetired()).resolves.toBeUndefined();

		expect(steps).toEqual([]);
	});
});
