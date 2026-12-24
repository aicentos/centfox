// 按 desktop-release 的 dispatch inputs 解析要打包的平台矩阵。
// 默认只打 macOS arm64 / Windows / Linux：macos-x64 的 Intel runner 反复
// 拖住发版，改为显式勾选才打，且它失败不阻塞 promote（见 workflow 中
// promote 的 always() 与 promote 脚本的 --mac-arches 必需架构语义）。
import { pathToFileURL } from "node:url";

export const DESKTOP_BUILD_PLATFORMS = Object.freeze([
	{ key: "macos_arm64", platform: "macos-arm64", runner: "macos-26", command: "dist:mac:arm64", macArch: "arm64", defaultEnabled: true },
	{ key: "windows", platform: "windows", runner: "windows-latest", command: "dist:win", macArch: "", defaultEnabled: true },
	{ key: "linux", platform: "linux", runner: "ubuntu-latest", command: "dist:linux", macArch: "", defaultEnabled: true },
	{ key: "macos_x64", platform: "macos-x64", runner: "macos-26-intel", command: "dist:mac:x64", macArch: "x64", defaultEnabled: false },
]);

function parseBoolean(value, fallback, name) {
	if (value === undefined || value === null || String(value).trim() === "") return fallback;
	const normalized = String(value).trim().toLowerCase();
	if (normalized === "true") return true;
	if (normalized === "false") return false;
	throw new Error(`[desktop-build-matrix] ${name} must be true or false, got ${String(value)}`);
}

export function resolveDesktopBuildMatrix(inputs = {}) {
	const selected = DESKTOP_BUILD_PLATFORMS.filter((entry) =>
		parseBoolean(inputs[entry.key], entry.defaultEnabled, entry.key),
	);
	if (selected.length === 0) {
		throw new Error("[desktop-build-matrix] no platform selected; enable at least one build_* input");
	}
	const platforms = selected.map(({ platform, runner, command, macArch }) => ({ platform, runner, command, macArch }));
	const promotePlatforms = [
		...(selected.some((entry) => entry.key === "windows") ? ["windows"] : []),
		...(selected.some((entry) => entry.macArch) ? ["mac"] : []),
		...(selected.some((entry) => entry.key === "linux") ? ["linux"] : []),
	];
	// promote 必需的 mac 架构：arm64 选了就只必需 arm64，x64 是可选增补，
	// 构建失败时不阻塞上线；只选 x64 时它才是必需。
	const macArches = selected.some((entry) => entry.key === "macos_arm64")
		? ["arm64"]
		: selected.some((entry) => entry.key === "macos_x64")
			? ["x64"]
			: [];
	return { platforms, promotePlatforms, macArches };
}

export function toGithubOutput({ platforms, promotePlatforms, macArches }) {
	return [
		`build-matrix=${JSON.stringify({ include: platforms })}`,
		`promote-platforms=${promotePlatforms.join(",")}`,
		`mac-arches=${macArches.join(",")}`,
	].join("\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const resolved = resolveDesktopBuildMatrix({
		macos_arm64: process.env.INPUT_BUILD_MACOS_ARM64,
		macos_x64: process.env.INPUT_BUILD_MACOS_X64,
		windows: process.env.INPUT_BUILD_WINDOWS,
		linux: process.env.INPUT_BUILD_LINUX,
	});
	console.log(toGithubOutput(resolved));
}
