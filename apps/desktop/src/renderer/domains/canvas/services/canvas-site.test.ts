import { describe, expect, it } from "vitest";
import { CANVAS_PARTITION, CANVAS_URL, isCanvasOrigin } from "./canvas-site";

describe("canvas-site", () => {
	it("指向 canvas.centfox.aicentos.com 且 partition 独立持久", () => {
		expect(CANVAS_URL).toBe("https://canvas.centfox.aicentos.com/");
		expect(CANVAS_PARTITION).toBe("persist:canvas");
	});

	it("isCanvasOrigin 只认画布域名", () => {
		expect(isCanvasOrigin("https://canvas.centfox.aicentos.com/")).toBe(true);
		expect(isCanvasOrigin("https://canvas.centfox.aicentos.com/canvas/1")).toBe(true);
		expect(isCanvasOrigin("https://aicentos.com/keys")).toBe(false);
		expect(isCanvasOrigin("about:blank")).toBe(false);
		expect(isCanvasOrigin("not a url")).toBe(false);
	});
});
