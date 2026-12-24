#!/usr/bin/env node
// 把技能目录打成 .centfoxpkg：zip 容器 + centfoxpkg.json 清单
// （逐文件 SHA-256，可选 Ed25519 签名）。
// 用法: node scripts/pack-skill-centfoxpkg.mjs <skillDir> [out.centfoxpkg] [--key private.pem]
// 防偷边界：本地运行必然落盘明文，本格式防篡改/验来源，不能阻止本机复制。
import { createHash, sign } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, relative } from "node:path";

const require = createRequire(new URL("../apps/desktop/package.json", import.meta.url));
const AdmZip = require("adm-zip");

const [dir, outArg, ...rest] = process.argv.slice(2);
if (!dir) {
	console.error("usage: pack-skill-centfoxpkg.mjs <skillDir> [out.centfoxpkg] [--key private.pem]");
	process.exit(1);
}
const keyIdx = rest.indexOf("--key");
const files = {};
const zip = new AdmZip();
const walk = (d) => {
	for (const entry of readdirSync(d)) {
		const full = join(d, entry);
		if (statSync(full).isDirectory()) walk(full);
		else {
			const rel = relative(dir, full).split("\\").join("/");
			if (rel === "centfoxpkg.json") continue;
			const data = readFileSync(full);
			files[rel] = createHash("sha256").update(data).digest("hex");
			zip.addFile(rel, data);
		}
	}
};
walk(dir);
const skillMd = readFileSync(join(dir, "SKILL.md"), "utf-8");
const name = skillMd.match(/^name:\s*(.+)$/m)?.[1].trim();
const version = skillMd.match(/^version:\s*(.+)$/m)?.[1].trim() ?? "0.0.0";
if (!name) throw new Error("SKILL.md missing name");
const manifest = { format: "centfoxpkg", formatVersion: 1, kind: "skill", name, version, files };
if (keyIdx >= 0) {
	const { createPublicKey } = await import("node:crypto");
	const privateKey = readFileSync(rest[keyIdx + 1], "utf-8");
	const sorted = {};
	for (const k of Object.keys(files).sort()) sorted[k] = files[k];
	const canonical = JSON.stringify({ ...manifest, files: sorted });
	manifest.signature = {
		algorithm: "ed25519",
		publicKeyPem: createPublicKey(privateKey).export({ type: "spki", format: "pem" }).toString(),
		value: sign(null, Buffer.from(canonical), privateKey).toString("base64"),
	};
}
zip.addFile("centfoxpkg.json", Buffer.from(JSON.stringify(manifest, null, 2)));
const out = outArg && !outArg.startsWith("--") ? outArg : `${name}-${version}.centfoxpkg`;
writeFileSync(out, zip.toBuffer());
console.log(`packed ${out} (${Object.keys(files).length} files${manifest.signature ? ", signed" : ""})`);
