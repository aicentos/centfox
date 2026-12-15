// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@centfox-org/plugin-sdk", () => ({
	useTranslation: () => ({
		t: (key: string, vars?: Record<string, string>) =>
			vars ? `${key} ${Object.values(vars).join("-")}` : key,
	}),
}));

import { TimeRangeControls } from "./TimeRangeControls";

describe("TimeRangeControls", () => {
	it("marks start/end at the playhead and sends one time-range", async () => {
		const sendToAgent = vi.fn(async () => {});
		const host = { sendToAgent };
		const { rerender } = render(
			<TimeRangeControls host={host} currentTime={12} duration={120} resetKey="a.mp3:0" />,
		);
		fireEvent.click(screen.getByText(/timeRange\.setStart/));
		rerender(
			<TimeRangeControls host={host} currentTime={45} duration={120} resetKey="a.mp3:0" />,
		);
		fireEvent.click(screen.getByText(/timeRange\.setEnd/));
		const send = screen.getByText(/timeRange\.sendRange/);
		fireEvent.click(send);
		expect(sendToAgent).toHaveBeenCalledTimes(1);
		expect(sendToAgent).toHaveBeenCalledWith({ kind: "time-range", startSec: 12, endSec: 45 });
		expect(await screen.findByText("timeRange.sent")).toBeTruthy();
	});

	it("renders nothing without a host sendToAgent", () => {
		const { container } = render(
			<TimeRangeControls currentTime={0} duration={10} resetKey="x" />,
		);
		expect(container.firstChild).toBeNull();
	});
});
