const SUPPORTED_PROVIDERS = new Set(["generic", "github"]);
const DEFAULT_UPDATE_PROVIDER = "github";
const DEFAULT_UPDATE_GITHUB_OWNER = "aicentos";
const DEFAULT_UPDATE_GITHUB_REPO = "centfox";

/**
 * Centfox 更新源默认指向 aicentos/centfox 的 GitHub Release（私有仓库阶段
 * 公开用户尚无法下载，正式分发前需换公开渠道）；不再读取上游 Centfox 的 R2 更新源。
 * 显式设置 CENTFOX_UPDATE_PROVIDER=generic + CENTFOX_UPDATE_URL 可改走自有 CDN。
 */

function requireValue(env, key, provider) {
	const value = env[key]?.trim();
	if (!value) {
		throw new Error(`[update-publish] ${key} is required when CENTFOX_UPDATE_PROVIDER=${provider}`);
	}
	return value;
}

function normalizeHttpUrl(rawUrl) {
	const url = new URL(rawUrl);
	if (url.protocol !== "https:" && url.protocol !== "http:") {
		throw new Error("[update-publish] CENTFOX_UPDATE_URL must use http or https");
	}
	return url.toString().replace(/\/+$/, "");
}

export function resolveUpdatePublishConfig(env = process.env) {
	const provider = (env.CENTFOX_UPDATE_PROVIDER?.trim() || DEFAULT_UPDATE_PROVIDER).toLowerCase();
	if (!SUPPORTED_PROVIDERS.has(provider)) {
		throw new Error(
			`[update-publish] unsupported CENTFOX_UPDATE_PROVIDER=${provider}; expected generic or github`,
		);
	}
	if (provider === "generic") {
		return {
			provider: "generic",
			url: normalizeHttpUrl(requireValue(env, "CENTFOX_UPDATE_URL", provider)),
			useMultipleRangeRequest: true,
		};
	}

	return {
		provider: "github",
		owner: env.CENTFOX_UPDATE_GITHUB_OWNER?.trim() || DEFAULT_UPDATE_GITHUB_OWNER,
		repo: env.CENTFOX_UPDATE_GITHUB_REPO?.trim() || DEFAULT_UPDATE_GITHUB_REPO,
		releaseType: "release",
	};
}
