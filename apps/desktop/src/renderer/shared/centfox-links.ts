export const CENTFOX_WEBSITE_URL = "https://centfox.aicentos.com";

export const CENTFOX_DOWNLOAD_URL = `${CENTFOX_WEBSITE_URL}/download`;
export const CENTFOX_FEEDBACK_URL = "mailto:hello@centfox.aicentos.com";

export function openCentfoxDocs(): void {
	void window.centfox.shell.openExternal(`${CENTFOX_WEBSITE_URL}/docs`);
}
