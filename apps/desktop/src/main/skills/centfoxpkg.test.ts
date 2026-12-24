import { generateKeyPairSync, sign } from "node:crypto";
import { describe, expect, it } from "vitest";
import { canonicalManifest, parseCentfoxPkgManifest, sha256Hex, verifyCentfoxPkg } from "./centfoxpkg.js";

function fixture() {
	const entries = new Map([
		["SKILL.md", Buffer.from("---\nname: demo\ndescription: d\n---\n")],
		["scripts/run.cjs", Buffer.from("console.log(1)")],
	]);
	const manifest = {
		format: "centfoxpkg" as const,
		formatVersion: 1 as const,
		kind: "skill" as const,
		name: "demo",
		version: "1.0.0",
		files: Object.fromEntries([...entries].map(([p, d]) => [p, sha256Hex(d)])),
	};
	return { entries, manifest };
}

describe("centfoxpkg skill package", () => {
	it("verifies checksums and rejects tampering or extra files", () => {
		const { entries, manifest } = fixture();
		expect(() => verifyCentfoxPkg(manifest, entries)).not.toThrow();
		const tampered = new Map(entries);
		tampered.set("scripts/run.cjs", Buffer.from("evil"));
		expect(() => verifyCentfoxPkg(manifest, tampered)).toThrow(/checksum mismatch/);
		const extra = new Map(entries);
		extra.set("extra.txt", Buffer.from("x"));
		expect(() => verifyCentfoxPkg(manifest, extra)).toThrow(/unlisted file/);
	});

	it("verifies ed25519 signature", () => {
		const { entries, manifest } = fixture();
		const { publicKey, privateKey } = generateKeyPairSync("ed25519");
		const signed = {
			...manifest,
			signature: {
				algorithm: "ed25519" as const,
				publicKeyPem: publicKey.export({ type: "spki", format: "pem" }).toString(),
				value: sign(null, Buffer.from(canonicalManifest(manifest)), privateKey).toString("base64"),
			},
		};
		expect(() => verifyCentfoxPkg(signed, entries)).not.toThrow();
		expect(() => verifyCentfoxPkg({ ...signed, version: "9.9.9" }, entries)).toThrow(/signature/);
	});

	it("parses manifest and rejects other kinds", () => {
		const { manifest } = fixture();
		expect(parseCentfoxPkgManifest(JSON.stringify(manifest)).name).toBe("demo");
		expect(() => parseCentfoxPkgManifest(JSON.stringify({ ...manifest, kind: "plugin" }))).toThrow(/Invalid/);
	});
});
