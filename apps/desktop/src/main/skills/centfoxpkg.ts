import { createHash, verify as cryptoVerify } from "node:crypto";

/**
 * .centfoxpkg 技能包格式（kind: "skill"）。
 *
 * 容器仍是 zip，但根目录必须有 `centfoxpkg.json` 清单：
 * 逐文件 SHA-256 + 可选 Ed25519 签名（对去掉 signature 字段的
 * 规范化清单 JSON 签名，公钥随包携带）。
 *
 * 防偷边界（诚实说明）：本地运行的技能最终要落盘成明文文件，
 * 本机用户总能读到内容，本格式不能阻止复制。它提供的是：
 * 1) 防篡改——任何文件被改/增删，导入时校验失败直接拒绝；
 * 2) 来源可验——签名公钥指纹可与发布者公布的指纹比对，
 *    冒名重打包会换指纹；3) 分发形态统一，不再是裸 zip 随便改。
 * 真正的保密需要服务端执行/授权校验，不在本格式范围内。
 */
export interface CentfoxPkgManifest {
	format: "centfoxpkg";
	formatVersion: 1;
	kind: "skill";
	name: string;
	version: string;
	files: Record<string, string>;
	signature?: { algorithm: "ed25519"; publicKeyPem: string; value: string };
}

export function canonicalManifest(manifest: CentfoxPkgManifest): string {
	const { signature: _ignored, ...rest } = manifest;
	const files: Record<string, string> = {};
	for (const key of Object.keys(rest.files).sort()) files[key] = rest.files[key];
	return JSON.stringify({ ...rest, files });
}

export function sha256Hex(data: Buffer): string {
	return createHash("sha256").update(data).digest("hex");
}

export function parseCentfoxPkgManifest(raw: string): CentfoxPkgManifest {
	const value = JSON.parse(raw) as Partial<CentfoxPkgManifest>;
	if (
		value.format !== "centfoxpkg" ||
		value.formatVersion !== 1 ||
		value.kind !== "skill" ||
		typeof value.name !== "string" ||
		typeof value.version !== "string" ||
		typeof value.files !== "object" ||
		value.files === null
	) {
		throw new Error("Invalid centfoxpkg manifest");
	}
	return value as CentfoxPkgManifest;
}

/** entries: 包内相对路径 -> 内容（不含 centfoxpkg.json 本身）。校验失败抛错。 */
export function verifyCentfoxPkg(manifest: CentfoxPkgManifest, entries: Map<string, Buffer>): void {
	for (const [path, expected] of Object.entries(manifest.files)) {
		const data = entries.get(path);
		if (!data) throw new Error(`centfoxpkg missing file: ${path}`);
		if (sha256Hex(data) !== expected) throw new Error(`centfoxpkg checksum mismatch: ${path}`);
	}
	for (const path of entries.keys()) {
		if (!(path in manifest.files)) throw new Error(`centfoxpkg unlisted file: ${path}`);
	}
	if (manifest.signature) {
		const ok = cryptoVerify(
			null,
			Buffer.from(canonicalManifest(manifest), "utf-8"),
			manifest.signature.publicKeyPem,
			Buffer.from(manifest.signature.value, "base64"),
		);
		if (!ok) throw new Error("centfoxpkg signature verification failed");
	}
}
