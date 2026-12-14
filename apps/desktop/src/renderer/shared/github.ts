/** Centfox 的开源仓库与反馈入口：Star 引导、关于页与「去 GitHub」类入口共用一处。 */
export const CENTFOX_GITHUB_URL = "https://github.com/aicentos/centfox";
export const CENTFOX_ISSUES_URL = `${CENTFOX_GITHUB_URL}/issues`;

/** 在系统浏览器里打开 Centfox 的 GitHub 仓库。 */
export function openCentfoxGithub(): void {
	void window.centfox.shell.openExternal(CENTFOX_GITHUB_URL);
}
