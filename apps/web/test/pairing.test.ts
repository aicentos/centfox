import {
	buildInviteQr,
	buildPairingUri,
	generateIdentityKeyPair,
	inviteBoxId,
	sealInvite,
	toBase64Url,
} from "@centfox/remote-control";
import { describe, expect, it } from "vitest";
import {
	claimInviteCode,
	claimPastedText,
	consumePairHash,
	DEFAULT_RELAY_BASE_URL,
	deviceFromInvite,
	type FetchLike,
	PairingError,
	parsePairHash,
	subscribePairHash,
} from "../src/lib/pairing";

const desktopIdentity = generateIdentityKeyPair();
const inviteUri = buildPairingUri({
	version: 2,
	pairingId: "pairing-id-1234567890",
	mobileSecret: "mobile-secret-1234567890",
	desktopIdentityKey: toBase64Url(desktopIdentity.publicKey),
	desktopName: "IBRAHIM 的 Mac",
	lanEndpoints: ["192.168.1.10:43117"],
	relayBaseUrl: "wss://relay.centfox.aicentos.com",
});

async function mailboxFetch(code: string, password: string): Promise<{ fetchFn: FetchLike; urls: string[] }> {
	const envelope = await sealInvite(inviteUri, code, password);
	const urls: string[] = [];
	const fetchFn: FetchLike = async (url) => {
		urls.push(url);
		if (!url.endsWith(`/v2/invite/${inviteBoxId(code)}`)) {
			return { ok: false, status: 404, json: async () => ({}) };
		}
		return { ok: true, status: 200, json: async () => ({ envelope }) };
	};
	return { fetchFn, urls };
}

describe("claimInviteCode", () => {
	it("连接码+密码领取信箱并解析配对 URI", async () => {
		const { fetchFn, urls } = await mailboxFetch("K7Q29MXD", "123456");
		const invite = await claimInviteCode({ code: "k7q2-9mxd", password: "123456", fetchFn });
		expect(invite.pairingId).toBe("pairing-id-1234567890");
		expect(invite.desktopName).toBe("IBRAHIM 的 Mac");
		expect(invite.relayBaseUrl).toBe("wss://relay.centfox.aicentos.com");
		// 信箱走 https 且只带连接码哈希，不带码本身。
		expect(urls[0]).toContain("https://relay.centfox.aicentos.com/v2/invite/");
		expect(urls[0]).not.toContain("K7Q29MXD");
	});

	it("密码错报 wrong_password，码格式错不发请求", async () => {
		const { fetchFn, urls } = await mailboxFetch("K7Q29MXD", "123456");
		await expect(claimInviteCode({ code: "K7Q29MXD", password: "000000", fetchFn })).rejects.toMatchObject({
			code: "wrong_password",
		});
		await expect(claimInviteCode({ code: "SHORT", password: "123456", fetchFn })).rejects.toBeInstanceOf(
			PairingError,
		);
		expect(urls).toHaveLength(1);
	});

	it("信箱不存在报 mailbox_not_found", async () => {
		const fetchFn: FetchLike = async () => ({ ok: false, status: 404, json: async () => ({}) });
		await expect(claimInviteCode({ code: "K7Q29MXD", password: "123456", fetchFn })).rejects.toMatchObject({
			code: "mailbox_not_found",
		});
	});
});

describe("claimPastedText", () => {
	it("粘贴完整配对 URI 直接解析", async () => {
		const invite = await claimPastedText({ text: `  ${inviteUri}  ` });
		expect(invite.mobileSecret).toBe("mobile-secret-1234567890");
	});

	it("粘贴精简 QR 文本转连接码领取", async () => {
		const { fetchFn } = await mailboxFetch("K7Q29MXD", "123456");
		const invite = await claimPastedText({
			text: buildInviteQr({ code: "K7Q29MXD", password: "123456" }),
			fetchFn,
		});
		expect(invite.pairingId).toBe("pairing-id-1234567890");
	});

	it("垃圾文本报 invalid_uri", async () => {
		await expect(claimPastedText({ text: "hello" })).rejects.toMatchObject({ code: "invalid_uri" });
	});
});

describe("deviceFromInvite", () => {
	it("生成本机 identity 与 deviceId，relay 缺省兜底默认值", async () => {
		const invite = await claimPastedText({
			text: buildPairingUri({
				version: 2,
				pairingId: "pairing-id-1234567890",
				mobileSecret: "mobile-secret-1234567890",
				desktopIdentityKey: toBase64Url(desktopIdentity.publicKey),
				desktopName: "Mac",
				lanEndpoints: [],
			}),
		});
		const device = deviceFromInvite(invite, { remember: false });
		expect(device.relayBaseUrl).toBe(DEFAULT_RELAY_BASE_URL);
		expect(device.deviceId).toMatch(/^web-/);
		expect(device.identitySecretKey.length).toBeGreaterThan(20);
		expect(device.remember).toBe(false);
		expect(device.lastEventSequence).toBe(0);
		// 两次配对 identity 不同：桌面 pin 首个领取者，不能共用。
		const again = deviceFromInvite(invite, { remember: true });
		expect(again.identitySecretKey).not.toBe(device.identitySecretKey);
	});
});

describe("一键授权链接 hash", () => {
	it("解析 pair/pw 参数（带连字符连接码）", () => {
		expect(parsePairHash("#pair=K7Q2-9MXD&pw=482913")).toEqual({ code: "K7Q2-9MXD", password: "482913" });
		expect(parsePairHash("pair=K7Q29MXD&pw=482913")).toEqual({ code: "K7Q29MXD", password: "482913" });
	});

	it("无参数或畸形参数返回 undefined", () => {
		expect(parsePairHash("")).toBeUndefined();
		expect(parsePairHash("#")).toBeUndefined();
		expect(parsePairHash("#pair=K7Q2-9MXD")).toBeUndefined();
		expect(parsePairHash("#pw=482913")).toBeUndefined();
		expect(parsePairHash("#pair=SHORT&pw=482913")).toBeUndefined();
		expect(parsePairHash("#pair=K7Q2-9MXD&pw=12345")).toBeUndefined();
		expect(parsePairHash("#other=1")).toBeUndefined();
	});

	it("consume 后清除 hash，凭据不留地址栏", () => {
		const replaced: string[] = [];
		const params = consumePairHash(
			{ hash: "#pair=K7Q2-9MXD&pw=482913", pathname: "/", search: "" },
			{ replaceState: (_data, _unused, url) => replaced.push(url ?? "") },
		);
		expect(params).toEqual({ code: "K7Q2-9MXD", password: "482913" });
		expect(replaced).toEqual(["/"]);
	});

	it("畸形 hash 也清除，无 hash 不动 history", () => {
		const replaced: string[] = [];
		const history = { replaceState: (_d: unknown, _u: string, url?: string) => replaced.push(url ?? "") };
		expect(consumePairHash({ hash: "#pair=BAD", pathname: "/x", search: "?a=1" }, history)).toBeUndefined();
		expect(replaced).toEqual(["/x?a=1"]);
		expect(consumePairHash({ hash: "", pathname: "/", search: "" }, history)).toBeUndefined();
		expect(replaced).toHaveLength(1);
	});

	it("不清除迁移 hash，留给 consumeMigrateHash 领取", () => {
		const replaced: string[] = [];
		const history = { replaceState: (_d: unknown, _u: string, url?: string) => replaced.push(url ?? "") };
		expect(consumePairHash({ hash: "#migrate=abc", pathname: "/", search: "" }, history)).toBeUndefined();
		expect(replaced).toEqual([]);
	});

	it("页面已打开时新授权链接只改 hash 也能领取并清除", () => {
		// 回归：旧邀请失败后停留在配对页，桌面再发一键链接只触发 hashchange、
		// 不重载页面；不监听的话表单仍是旧码且 hash 里的凭据留在地址栏。
		const loc = { hash: "", pathname: "/", search: "" };
		const replaced: string[] = [];
		const history = {
			replaceState: (_d: unknown, _u: string, url?: string) => {
				replaced.push(url ?? "");
				loc.hash = "";
			},
		};
		let listener: (() => void) | undefined;
		const target = {
			addEventListener: (_type: string, fn: () => void) => {
				listener = fn;
			},
			removeEventListener: (_type: string, fn: () => void) => {
				if (listener === fn) listener = undefined;
			},
		};
		const received: unknown[] = [];
		const unsubscribe = subscribePairHash((params) => received.push(params), target, loc, history);
		loc.hash = "#pair=ABCD-EFGH&pw=123456";
		listener?.();
		expect(received).toEqual([{ code: "ABCD-EFGH", password: "123456" }]);
		expect(replaced).toEqual(["/"]);
		expect(loc.hash).toBe("");
		unsubscribe();
		expect(listener).toBeUndefined();
	});
});
