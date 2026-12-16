import { describe, expect, it } from "vitest";
import { ALL_PROBES, runProbeById, summarizeResults } from "../src/probes/index";
import type { ProbeContext, ProbeResult } from "../src/probes/types";

describe("security probe registry", () => {
	it("registers probes with unique ids", () => {
		expect(ALL_PROBES.length).toBeGreaterThan(0);
		const ids = ALL_PROBES.map((probe) => probe.id);
		expect(new Set(ids).size).toBe(ids.length);
	});

	it("returns null for an unknown probe id", async () => {
		await expect(runProbeById({} as ProbeContext, "no-such-probe")).resolves.toBeNull();
	});

	it("summarizes results by status and finding severity", () => {
		const result = (status: ProbeResult["status"], severity: ProbeResult["severity"]): ProbeResult => ({
			id: status,
			category: "test",
			title: status,
			status,
			severity,
			summary: "",
			durationMs: 0,
		});
		const summary = summarizeResults([
			result("pass", "info"),
			result("finding", "critical"),
			result("finding", "high"),
			result("blocked", "low"),
		]);
		expect(summary.counts).toMatchObject({ pass: 1, finding: 2, blocked: 1 });
		expect(summary.critical).toBe(1);
		expect(summary.high).toBe(1);
	});
});
