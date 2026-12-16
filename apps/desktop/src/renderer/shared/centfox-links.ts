export const CENTFOX_WEBSITE_URL = "https://centfox.aicentos.com";

export const CENTFOX_DOWNLOAD_URL = `${CENTFOX_WEBSITE_URL}/download`;
export const CENTFOX_FEEDBACK_URL = "mailto:aicentos.ai@gmail.com";

export function openCentfoxDocs(): void {
	void window.centfox.shell.openExternal(`${CENTFOX_WEBSITE_URL}/docs`);
}

export const CENTFOX_GITHUB_URL = "https://github.com/aicentos/centfox";

export function openCentfoxGithub(): void {
	void window.centfox.shell.openExternal(CENTFOX_GITHUB_URL);
}
