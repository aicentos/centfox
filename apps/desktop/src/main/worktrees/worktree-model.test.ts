import { describe, expect, it } from "vitest";
import { uniqueBranchName } from "./worktree-model.js";

describe("branch names", () => {
	it("numbers a generated name that is taken", () => {
		expect(uniqueBranchName("fix", new Set())).toBe("centfox/fix");
		expect(uniqueBranchName("fix", new Set(["centfox/fix", "centfox/fix-2"]))).toBe("centfox/fix-3");
	});
});
