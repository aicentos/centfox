import { describe, expect, it } from "vitest";
import { completeDevicePairing } from "./remote-device-pairings.js";

const pending = {
	cloudEnabled: true,
	devices: [],
	pendingPairings: [{ pairingId: "pairing-1", mobileSecretHash: "hash", expiresAt: 10_000 }],
};

describe("completeDevicePairing client kind", () => {
	it("persists the kind the client reported at claim time", () => {
		const { device } = completeDevicePairing(pending, "pairing-1", "key", "Chrome · macOS", 1_000, "web");
		expect(device.clientKind).toBe("web");
	});

	it("leaves the kind unset for older clients that report none", () => {
		const { device } = completeDevicePairing(pending, "pairing-1", "key", "Pixel 9", 1_000);
		expect(device.clientKind).toBeUndefined();
	});
});
