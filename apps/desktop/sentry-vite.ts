import { resolve } from "node:path";
import { sentryVitePlugin } from "@sentry/vite-plugin";
import type { PluginOption } from "vite";

interface SentryBuildSetup {
	enabled: boolean;
	plugins: PluginOption[];
}

// Centfox 默认关闭 Sentry：无 key 时本就是 noop，这里进一步保证
// 即使构建环境注入了 Sentry 凭据也不上传 sourcemap。
const CENTFOX_SENTRY_ENABLED = false;

export function createSentryBuildSetup(env: Record<string, string>, outputDirectory: string): SentryBuildSetup {
	const authToken = readValue(env, "CENTFOX_SENTRY_AUTH_TOKEN");
	const org = readValue(env, "CENTFOX_SENTRY_ORG");
	const project = readValue(env, "CENTFOX_SENTRY_PROJECT");
	const release = readValue(env, "CENTFOX_SENTRY_RELEASE");
	if (!CENTFOX_SENTRY_ENABLED || !authToken || !org || !project || !release) return { enabled: false, plugins: [] };

	const outputGlob = resolve(process.cwd(), outputDirectory).replaceAll("\\", "/");
	return {
		enabled: true,
		plugins: [
			sentryVitePlugin({
				authToken,
				org,
				project,
				url: readValue(env, "CENTFOX_SENTRY_URL"),
				telemetry: false,
				release: {
					name: release,
					setCommits: false,
				},
				sourcemaps: {
					assets: [`${outputGlob}/**/*.js`, `${outputGlob}/**/*.js.map`],
					filesToDeleteAfterUpload: `${outputGlob}/**/*.map`,
				},
			}),
		],
	};
}

export function readValue(env: Record<string, string>, key: string): string | undefined {
	const value = (process.env[key] ?? env[key])?.trim();
	return value ? value : undefined;
}
