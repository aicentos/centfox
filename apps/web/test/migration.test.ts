import { describe, expect, it } from "vitest";
import {
	buildMigrationUrl,
	consumeMigrateHash,
	parseMigrateHash,
	shouldShowMigrationBanner,
} from "../src/lib/migration";
import type { PairedDevice } from "../src/lib/storage";

const device: PairedDevice = {
	pairingId: "pairing-1",
	mobileSecret: "secret-1",
	desktopIdentityKey: "desktop-key",
	desktopName: "IBRAHIM 的 Mac",
	relayBaseUrl: "wss://relay.aicentos.com",
	deviceId: "web-abc",
	identitySecretKey: "identity-secret",
	lastEventSequence: 42,
	remember: true,
};

describe("domain migration", () => {
	it("迁移链接指向新域名且凭据只在 fragment，往返解析一致", () => {
		const url = buildMigrationUrl(device);
		expect(url.startsWith("https://app.centfox.aicentos.com/#migrate=")).toBe(true);
		const hash = url.slice(url.indexOf("#"));
		expect(parseMigrateHash(hash)).toEqual(device);
	});

	it("畸形/无关 hash 返回 undefined", () => {
		expect(parseMigrateHash("")).toBeUndefined();
		expect(parseMigrateHash("#pair=K7Q29MXD&pw=123456")).toBeUndefined();
		expect(parseMigrateHash("#migrate=!!!not-base64!!!")).toBeUndefined();
		expect(parseMigrateHash(`#migrate=${btoa("{}")}`)).toBeUndefined();
	});

	it("consumeMigrateHash 领取后立即清除 hash", () => {
		const url = buildMigrationUrl(device);
		const calls: string[] = [];
		const consumed = consumeMigrateHash(
			{ hash: url.slice(url.indexOf("#")), pathname: "/", search: "" },
			{ replaceState: (_data, _unused, next) => calls.push(next ?? "") },
		);
		expect(consumed).toEqual(device);
		expect(calls).toEqual(["/"]);
	});

	it("横幅只在旧域名已配对且未关闭时显示", () => {
		expect(shouldShowMigrationBanner({ hostname: "app.aicentos.com", paired: true, dismissed: false })).toBe(true);
		expect(shouldShowMigrationBanner({ hostname: "app.centfox.aicentos.com", paired: true, dismissed: false })).toBe(
			false,
		);
		expect(shouldShowMigrationBanner({ hostname: "app.aicentos.com", paired: false, dismissed: false })).toBe(false);
		expect(shouldShowMigrationBanner({ hostname: "app.aicentos.com", paired: true, dismissed: true })).toBe(false);
	});
});
