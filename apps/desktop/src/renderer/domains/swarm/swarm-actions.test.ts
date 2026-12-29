import { describe, expect, it } from "vitest";
import { swarmActionErrorKey } from "./swarm-actions";

describe("swarmActionErrorKey", () => {
	it("maps named kernel refusals", () => {
		expect(swarmActionErrorKey("unknown-member")).toBe("errors.unknownWorker");
		expect(swarmActionErrorKey("retired-member")).toBe("errors.retiredWorker");
		expect(swarmActionErrorKey("swarm-not-running")).toBe("errors.notRunning");
	});

	it("maps thrown prose refusals by semantics", () => {
		expect(swarmActionErrorKey(new Error("unknown swarm worker: ada"))).toBe("errors.unknownWorker");
		expect(swarmActionErrorKey(new Error("worker ada has retired"))).toBe("errors.retiredWorker");
		expect(swarmActionErrorKey(new Error("swarm is paused; resume it before messaging"))).toBe(
			"errors.notRunning",
		);
		expect(swarmActionErrorKey(new Error("swarm mode is disabled"))).toBe("errors.unavailable");
	});

	it("leaves unrecognized errors unmapped", () => {
		expect(swarmActionErrorKey(new Error("disk full"))).toBeUndefined();
		expect(swarmActionErrorKey("needs-user-choice")).toBeUndefined();
	});
});
