import { describe, expect, it } from "vitest";
import {
	parseGitHubRemoteUrl,
	parseWorktreeList,
	pendingResolved,
	pickGitHubRemote,
	pullRequestBranch,
	uniqueBranchName,
} from "./worktree-model.js";

describe("GitHub remotes", () => {
	it("reads owner and repository from the URL forms git accepts", () => {
		for (const url of [
			"https://github.com/acme/widgets.git",
			"https://token@github.com/acme/widgets",
			"git@github.com:acme/widgets.git",
			"ssh://git@github.com/acme/widgets.git",
		]) {
			expect(parseGitHubRemoteUrl(url)).toEqual({ owner: "acme", repo: "widgets" });
		}
		expect(parseGitHubRemoteUrl("https://gitlab.com/acme/widgets.git")).toBeNull();
	});

	it("prefers upstream in a fork, then origin, then any GitHub remote", () => {
		const config = [
			"remote.mine.url git@github.com:me/widgets.git",
			"remote.origin.url git@github.com:me/widgets.git",
			"remote.upstream.url https://github.com/acme/widgets.git",
		].join("\n");
		expect(pickGitHubRemote(config)).toEqual({ remote: "upstream", owner: "acme", repo: "widgets" });
		expect(
			pickGitHubRemote("remote.mirror.url https://example.com/x.git\nremote.gh.url git@github.com:a/b.git"),
		).toEqual({ remote: "gh", owner: "a", repo: "b" });
		expect(pickGitHubRemote("remote.origin.url /srv/repo.git")).toBeNull();
	});
});

describe("branch names", () => {
	it("keeps a pull request's own branch name, and puts a fork's on pr/<n>", () => {
		expect(pullRequestBranch({ number: 7, headRef: "feature-x", crossRepository: false })).toBe("feature-x");
		expect(pullRequestBranch({ number: 9, headRef: "main", crossRepository: true })).toBe("pr/9");
	});

	it("numbers a generated name that is taken", () => {
		expect(uniqueBranchName("fix", new Set())).toBe("centfox/fix");
		expect(uniqueBranchName("fix", new Set(["centfox/fix", "centfox/fix-2"]))).toBe("centfox/fix-3");
	});
});

describe("files an apply left to merge", () => {
	const id = (content: Buffer | null) => content?.toString("utf8") ?? null;
	const conflict = { path: "/repo/app.ts", kind: "conflict" as const, contentId: null };
	const unmerged = { path: "/repo/logo.bin", kind: "unmerged" as const, contentId: "as left" };

	it("counts a conflict resolved once no marker line is left, or the file is gone", () => {
		const marked = "<<<<<<< project\nmine\n=======\ntheirs\n>>>>>>> worktree\n";
		expect(pendingResolved(conflict, Buffer.from(marked), id)).toBe(false);
		expect(pendingResolved(conflict, Buffer.from(">>>>>>> worktree\n"), id)).toBe(false);
		expect(pendingResolved(conflict, Buffer.from("mine and theirs\n"), id)).toBe(true);
		// A marker quoted inside a line is not one.
		expect(pendingResolved(conflict, Buffer.from('const s = "<<<<<<< project";\n'), id)).toBe(true);
		expect(pendingResolved(conflict, null, id)).toBe(true);
	});

	it("counts CRLF conflict markers as unresolved, as a Windows project file gets them", () => {
		const marked = "<<<<<<< project\r\nmine\r\n=======\r\ntheirs\r\n>>>>>>> worktree\r\n";
		expect(pendingResolved(conflict, Buffer.from(marked), id)).toBe(false);
		expect(pendingResolved(conflict, Buffer.from("mine and theirs\r\n"), id)).toBe(true);
	});

	it("parses a worktree list with CRLF line endings without keeping the \\r", () => {
		const raw =
			"worktree C:\\repo\r\nHEAD abc\r\nbranch refs/heads/main\r\n\r\nworktree C:\\repo\\.centfox\\worktrees\\x\r\nHEAD def\r\nbranch refs/heads/centfox/x\r\n";
		expect(parseWorktreeList(raw)).toEqual([
			{ path: "C:\\repo", head: "abc", branch: "main", bare: false, prunable: false },
			{
				path: "C:\\repo\\.centfox\\worktrees\\x",
				head: "def",
				branch: "centfox/x",
				bare: false,
				prunable: false,
			},
		]);
	});

	it("counts a file that could not be merged line by line handled once it is no longer as the apply left it", () => {
		expect(pendingResolved(unmerged, Buffer.from("as left"), id)).toBe(false);
		expect(pendingResolved(unmerged, Buffer.from("picked a side"), id)).toBe(true);
		expect(pendingResolved(unmerged, null, id)).toBe(true);
	});
});
