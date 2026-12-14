import { expect, it } from "vitest";
import { toCentfoxFileUrl } from "../src/cards/file-url";

it("converts a Windows path into a valid centfox-file URL", () => {
	const url = toCentfoxFileUrl(String.raw`C:\Users\flowerwine\.centfox\conversation\frame 1.png`);

	expect(url).toBe("centfox-file://local/C:/Users/flowerwine/.centfox/conversation/frame%201.png");
	expect(new URL(url)).toMatchObject({ host: "local", pathname: "/C:/Users/flowerwine/.centfox/conversation/frame%201.png" });
});

it("preserves the leading separator of a POSIX path", () => {
	expect(toCentfoxFileUrl("/home/user/frame.png")).toBe("centfox-file://local/home/user/frame.png");
});
