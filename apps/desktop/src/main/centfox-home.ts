import { homedir } from "node:os";
import { join } from "node:path";

/**
 * 与 `@centfox/action-rpc` 的路径工具保持同一语义，但不引入其服务端（Hono）依赖。
 * 主进程入口需要在 app ready 前同步求值，静态 import action-rpc 会把整套 RPC 服务端
 * 打进主进程冷启动图。
 */
export const CENTFOX_HOME_ENV = "CENTFOX_HOME";
const CENTFOX_CONFIG_DIR_ENV = "CENTFOX_CONFIG_DIR";
const DEFAULT_CONFIG_DIR_NAME = ".centfox";

function expandTilde(path: string): string {
	if (path === "~") return homedir();
	if (path.startsWith("~/")) return join(homedir(), path.slice(2));
	return path;
}

export function getCentfoxHomePath(): string {
	const explicit = process.env[CENTFOX_HOME_ENV];
	if (explicit) return expandTilde(explicit);
	return join(homedir(), process.env[CENTFOX_CONFIG_DIR_ENV] || DEFAULT_CONFIG_DIR_NAME);
}
