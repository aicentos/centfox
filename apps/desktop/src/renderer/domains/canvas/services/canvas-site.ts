/** CentCanvas 内嵌站点（canvas.centfox.aicentos.com）常量。 */
export const CANVAS_ORIGIN = "https://canvas.centfox.aicentos.com";
export const CANVAS_URL = `${CANVAS_ORIGIN}/`;
/** 内嵌站点独立 partition：画布本地数据（渠道/素材）持久保留，与 Aicentos 页互不干扰。 */
export const CANVAS_PARTITION = "persist:canvas";

export function isCanvasOrigin(url: string): boolean {
	try {
		return new URL(url).origin === CANVAS_ORIGIN;
	} catch {
		return false;
	}
}
