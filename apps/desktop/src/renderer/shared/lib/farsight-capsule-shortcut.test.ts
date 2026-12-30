// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { toggleFarsightCapsuleVisibility } from "./farsight-capsule-shortcut";

describe("toggleFarsightCapsuleVisibility", () => {
	beforeEach(() => {
		window.localStorage.clear();
	});

	it("hides a visible capsule and broadcasts the shared prefs event", () => {
		const events: Event[] = [];
		const listener = (event: Event): void => {
			events.push(event);
		};
		window.addEventListener("centfox:farsight-prefs-changed", listener);
		try {
			expect(toggleFarsightCapsuleVisibility()).toBe(false);
			expect(window.localStorage.getItem("centfox.farsight.hidden")).toBe("1");
			expect(events).toHaveLength(1);
			expect(toggleFarsightCapsuleVisibility()).toBe(true);
			expect(window.localStorage.getItem("centfox.farsight.hidden")).toBe("0");
		} finally {
			window.removeEventListener("centfox:farsight-prefs-changed", listener);
		}
	});
});
