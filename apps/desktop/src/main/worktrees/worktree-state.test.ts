import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CENTFOX_HOME_ENV } from "@centfox/action-rpc";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	projectCwdForWorktreeSession,
	rememberWorktreeSession,
	resetWorktreeStateCache,
	worktreeSessionCwdsOf,
} from "./worktree-state.js";

let scratch: string;
let previousHome: string | undefined;

beforeEach(() => {
	scratch = realpathSync.native(mkdtempSync(join(tmpdir(), "centfox-worktree-state-")));
	previousHome = process.env[CENTFOX_HOME_ENV];
	process.env[CENTFOX_HOME_ENV] = join(scratch, "home");
	resetWorktreeStateCache();
});

afterEach(() => {
	if (previousHome === undefined) delete process.env[CENTFOX_HOME_ENV];
	else process.env[CENTFOX_HOME_ENV] = previousHome;
	resetWorktreeStateCache();
	rmSync(scratch, { recursive: true, force: true });
});

describe("remembered worktree sessions", () => {
	it("keeps the spelling the session ran under, and matches the other spelling on lookup", () => {
		// The same directory under two spellings, like a Windows 8.3 short name
		// (C:\Users\RUNNER~1\…) next to the long name Git reports. The session
		// shard is encoded from the spelling the session ran under, so listing
		// must hand that spelling back, not the expanded one.
		const project = join(scratch, "project");
		const worktree = join(scratch, "worktree");
		const alias = join(scratch, "alias");
		mkdirSync(project, { recursive: true });
		mkdirSync(worktree, { recursive: true });
		symlinkSync(worktree, alias, "junction");

		rememberWorktreeSession(alias, project);

		expect(worktreeSessionCwdsOf(project)).toEqual([alias]);
		expect(projectCwdForWorktreeSession(alias)).toBe(project);
		expect(projectCwdForWorktreeSession(worktree)).toBe(project);
		expect(projectCwdForWorktreeSession(project)).toBeUndefined();
	});
});
