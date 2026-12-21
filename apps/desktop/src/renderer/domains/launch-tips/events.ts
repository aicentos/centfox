/** 在「关于 Centfox」里重播当前版本的启动提示。 */
export const LAUNCH_TIPS_REPLAY_EVENT = "centfox-launch-tips-replay";

export function openLaunchTipsReplay(): void {
	window.dispatchEvent(new Event(LAUNCH_TIPS_REPLAY_EVENT));
}
