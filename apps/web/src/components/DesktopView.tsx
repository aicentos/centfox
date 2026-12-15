import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Keyboard, Maximize, Monitor, RotateCcw, X } from "lucide-react";
import type { RemoteConnectionKind, RemoteInputCommand } from "@centfox/remote-desktop";
import type { MessageKey } from "../lib/i18n";
import {
	desktopViewerUrl,
	mapKeyEvent,
	mapPointerToRemote,
	normalizeWheel,
	screenBlocker,
	textCommands,
} from "../lib/screen";
import { type ScreenPhase, ScreenSession } from "../lib/screen-session";
import type { AppState, AppStore } from "../lib/store";

interface DesktopViewProps {
	readonly t: Record<MessageKey, string>;
	readonly state: AppState;
	readonly store: AppStore;
	readonly onClose: () => void;
}

const BLOCKER_KEYS = {
	"not-allowed": "desktopNotAllowed",
	offline: "desktopOffline",
	"update-desktop": "desktopUpdate",
	"screen-permission": "desktopScreenPermission",
	unavailable: "desktopUnavailable",
} as const;

const PHASE_KEYS: Partial<Record<ScreenPhase, MessageKey>> = {
	connecting: "desktopConnecting",
	disconnected: "desktopDisconnected",
	"ice-failed": "desktopIceFailed",
	"no-offer": "desktopNoOffer",
	"signaling-failed": "desktopSignalingFailed",
	ended: "desktopEnded",
};

/**
 * 远程桌面视图：打开即 screen.subscribe(true) 让桌面开始捕获，
 * 状态允许推流后才连 viewer 信令（权限被拒时不连，免得白白顶掉
 * 手机端的画面）；关闭/卸载时断信令并 subscribe(false)。
 * 画面走 video.srcObject，不经 URL，CSP 无需放宽（见 vite.config）。
 */
export function DesktopView({ t, state, store, onClose }: DesktopViewProps) {
	const [phase, setPhase] = useState<ScreenPhase>("connecting");
	const [attempt, setAttempt] = useState(0);
	const [inputReady, setInputReady] = useState(false);
	const [hasPicture, setHasPicture] = useState(false);
	const [connectionKind, setConnectionKind] = useState<RemoteConnectionKind>("unknown");
	const videoRef = useRef<HTMLVideoElement>(null);
	const frameRef = useRef<HTMLDivElement>(null);
	const keyInputRef = useRef<HTMLTextAreaElement>(null);
	const sessionRef = useRef<ScreenSession | undefined>(undefined);
	const subscribedRef = useRef(false);
	const heldKeysRef = useRef(new Set<string>());
	const heldButtonsRef = useRef(new Set<"left" | "middle" | "right">());
	const moveFrameRef = useRef<number | undefined>(undefined);
	const pendingMoveRef = useRef<RemoteInputCommand | undefined>(undefined);

	const online = state.link.status === "online";
	const device = state.device;
	const status = state.screenStatus;
	const blocker = screenBlocker({
		online,
		desktopControl: state.deviceStatus?.desktopControl,
		screenCapable: state.deviceStatus?.screen === true,
		status,
	});
	const viewOnly =
		status?.input === "permission_denied"
			? t.desktopInputPermission
			: status?.input === "unsupported"
				? t.desktopInputUnsupported
				: undefined;
	const canOperate = phase === "connected" && inputReady && status?.input === "ready";

	// 订阅：在线且桌面支持/允许时 subscribe(true)；离线后桌面忘了
	// 订阅，重连自动重订。卸载/关闭时 subscribe(false) 停捕获。
	useEffect(() => {
		if (!online || state.deviceStatus?.screen !== true || state.deviceStatus?.desktopControl === false) {
			subscribedRef.current = false;
			return;
		}
		if (subscribedRef.current) return;
		subscribedRef.current = true;
		void store.subscribeScreen(true).catch(() => {
			subscribedRef.current = false;
		});
	}, [online, state.deviceStatus?.screen, state.deviceStatus?.desktopControl, attempt, store]);

	useEffect(
		() => () => {
			if (subscribedRef.current) void store.subscribeScreen(false).catch(() => undefined);
			subscribedRef.current = false;
		},
		[store],
	);

	// 连接：订阅状态允许推流（streaming/stopped）才连信令。权限被拒/
	// 捕获失败时等 screen.status 变化（桌面授权后会主动推），不连
	// 信令顶掉手机画面。
	const screenState = status?.screen;
	useEffect(() => {
		if (!device || !online || blocker) return;
		if (screenState !== "streaming" && screenState !== "stopped") return;
		setPhase("connecting");
		setHasPicture(false);
		setConnectionKind("unknown");
		const session = new ScreenSession({
			target: desktopViewerUrl(device.relayBaseUrl, device.pairingId, device.mobileSecret),
			sessionId: device.pairingId,
			onStream: (stream) => {
				const video = videoRef.current;
				if (!video) return;
				video.srcObject = stream;
				void video.play().catch(() => undefined);
			},
			onPhase: setPhase,
			onConnectionKind: setConnectionKind,
		});
		sessionRef.current = session;
		void session.start();
		const inputPoll = setInterval(() => setInputReady(session.canSendInput), 400);
		return () => {
			clearInterval(inputPoll);
			setInputReady(false);
			releaseHeld();
			session.close();
			if (sessionRef.current === session) sessionRef.current = undefined;
			const video = videoRef.current;
			if (video) video.srcObject = null;
		};
		// attempt 变化即手动重试：重订 + 重连。
	}, [device, online, blocker, screenState, attempt]);

	function retry(): void {
		subscribedRef.current = false;
		setAttempt((value) => value + 1);
	}

	function send(command: RemoteInputCommand): void {
		if (!canOperate) return;
		sessionRef.current?.sendInput(command);
	}

	/** 失焦/关闭时释放按住的键与按钮，避免桌面卡住修饰键。 */
	function releaseHeld(): void {
		const session = sessionRef.current;
		if (session?.canSendInput && status?.input === "ready") {
			for (const code of heldKeysRef.current) {
				session.sendInput({ type: "key", code, action: "up", modifiers: [] });
			}
			for (const button of heldButtonsRef.current) {
				session.sendInput({ type: "pointer.button", x: 0.5, y: 0.5, button, action: "up" });
			}
		}
		heldKeysRef.current.clear();
		heldButtonsRef.current.clear();
	}

	function pointerPosition(event: PointerEvent<HTMLDivElement>) {
		const frame = frameRef.current;
		const video = videoRef.current;
		if (!frame || !video) return undefined;
		const rect = frame.getBoundingClientRect();
		return mapPointerToRemote(
			{ offsetX: event.clientX - rect.left, offsetY: event.clientY - rect.top },
			{ width: rect.width, height: rect.height },
			{ width: video.videoWidth, height: video.videoHeight },
		);
	}

	function onPointerMove(event: PointerEvent<HTMLDivElement>): void {
		if (!canOperate) return;
		// 触摸只有按下拖动才动指针；鼠标/笔悬停即跟随。
		if (event.pointerType === "touch" && event.buttons === 0) return;
		const mapped = pointerPosition(event);
		if (!mapped) return;
		pendingMoveRef.current = { type: "pointer.move", x: mapped.x, y: mapped.y };
		moveFrameRef.current ??= requestAnimationFrame(() => {
			moveFrameRef.current = undefined;
			if (pendingMoveRef.current) send(pendingMoveRef.current);
			pendingMoveRef.current = undefined;
		});
	}

	function onPointerButton(event: PointerEvent<HTMLDivElement>, action: "down" | "up"): void {
		// 只看模式不聚焦键盘入口，免得移动端误弹软键盘。
		if (status?.input === "ready") keyInputRef.current?.focus({ preventScroll: true });
		if (!canOperate) return;
		const button = event.button === 2 ? "right" : event.button === 1 ? "middle" : "left";
		const mapped = pointerPosition(event);
		if (!mapped) return;
		// 黑边上按下不转发（点错位置）；抬起总是转发，免得桌面按钮卡住。
		if (action === "down" && !mapped.inside) return;
		if (action === "down") {
			heldButtonsRef.current.add(button);
			frameRef.current?.setPointerCapture(event.pointerId);
		} else {
			heldButtonsRef.current.delete(button);
		}
		send({ type: "pointer.button", x: mapped.x, y: mapped.y, button, action });
	}

	// wheel 要 preventDefault 拦页面滚动，React 的 onWheel 是 passive，必须手动挂。
	useEffect(() => {
		const frame = frameRef.current;
		if (!frame) return;
		const onWheel = (event: WheelEvent) => {
			event.preventDefault();
			const { deltaX, deltaY } = normalizeWheel(event);
			if (deltaX !== 0 || deltaY !== 0) send({ type: "pointer.scroll", deltaX, deltaY });
		};
		frame.addEventListener("wheel", onWheel, { passive: false });
		return () => frame.removeEventListener("wheel", onWheel);
	});

	function onKey(event: KeyboardEvent<HTMLTextAreaElement>, action: "down" | "up"): void {
		const mapping = mapKeyEvent(
			{
				key: event.key,
				code: event.code,
				ctrlKey: event.ctrlKey,
				metaKey: event.metaKey,
				altKey: event.altKey,
				shiftKey: event.shiftKey,
				repeat: event.repeat,
				isComposing: event.nativeEvent.isComposing,
			},
			action,
		);
		if (mapping.preventDefault) event.preventDefault();
		for (const command of mapping.commands) {
			if (command.type === "key") {
				if (command.action === "down") heldKeysRef.current.add(command.code);
				else heldKeysRef.current.delete(command.code);
			}
			send(command);
		}
	}

	const overlayText = blocker
		? t[BLOCKER_KEYS[blocker]]
		: phase !== "connected"
			? PHASE_KEYS[phase]
				? t[PHASE_KEYS[phase] as MessageKey]
				: undefined
			: !hasPicture
				? t.desktopConnecting
				: undefined;
	const showRetry =
		blocker === "unavailable" || phase === "ice-failed" || phase === "no-offer" || phase === "signaling-failed" || phase === "ended";

	return (
		<section className="session-view desktop-view">
			<header className="session-head">
				<div className="session-head-title">
					<strong>
						<Monitor size={15} aria-hidden /> {t.remoteDesktop}
						{device ? ` · ${state.deviceStatus?.deviceName ?? device.desktopName}` : ""}
					</strong>
					<span className="muted small" role="status">
						{phase === "connected" && hasPicture
						? `${t.desktopLive}${connectionKind === "direct" ? ` · ${t.desktopDirect}` : connectionKind === "relay" ? ` · ${t.desktopRelay}` : ""}`
						: (overlayText ?? t.desktopConnecting)}
					</span>
				</div>
				{showRetry ? (
					<button type="button" className="ghost" onClick={retry}>
						<RotateCcw size={15} aria-hidden /> {t.desktopRetry}
					</button>
				) : null}
				<button
					type="button"
					className="ghost desktop-tool"
					onClick={() => keyInputRef.current?.focus({ preventScroll: true })}
					aria-label={t.desktopKeyboard}
					title={t.desktopKeyboard}
				>
					<Keyboard size={16} aria-hidden />
				</button>
				<button
					type="button"
					className="ghost desktop-tool"
					onClick={() => void frameRef.current?.requestFullscreen?.().catch(() => undefined)}
					aria-label={t.desktopFullscreen}
					title={t.desktopFullscreen}
				>
					<Maximize size={16} aria-hidden />
				</button>
				<button type="button" className="ghost desktop-tool" onClick={onClose} aria-label={t.desktopClose} title={t.desktopClose}>
					<X size={16} aria-hidden />
				</button>
			</header>

			{viewOnly && phase === "connected" ? (
				<p className="desktop-banner" role="status">
					{viewOnly}
				</p>
			) : null}

			<div
				ref={frameRef}
				className="desktop-frame"
				onPointerMove={onPointerMove}
				onPointerDown={(event) => onPointerButton(event, "down")}
				onPointerUp={(event) => onPointerButton(event, "up")}
				onPointerCancel={(event) => onPointerButton(event, "up")}
				onContextMenu={(event) => event.preventDefault()}
			>
				<video
					ref={videoRef}
					className="desktop-video"
					autoPlay
					muted
					playsInline
					onLoadedMetadata={() => setHasPicture(true)}
					onPlaying={() => setHasPicture(true)}
				/>
				{/* 键盘/IME 入口：可编辑元素才能组字；透明不挡画面，点击画面时聚焦它。 */}
				<textarea
					ref={keyInputRef}
					className="desktop-key-input"
					aria-label={t.desktopKeyboard}
					autoCapitalize="off"
					autoCorrect="off"
					autoComplete="off"
					spellCheck={false}
					rows={1}
					onKeyDown={(event) => onKey(event, "down")}
					onKeyUp={(event) => onKey(event, "up")}
					onCompositionEnd={(event) => {
						for (const command of textCommands(event.data)) send(command);
						event.currentTarget.value = "";
					}}
					onInput={(event) => {
						// 非组字输入已被 keydown 拦下；这里兜底清掉漏进来的字符。
						if (!event.nativeEvent.isComposing) event.currentTarget.value = "";
					}}
					onBlur={releaseHeld}
				/>
				{overlayText && !(phase === "connected" && hasPicture) ? (
					<div className="desktop-overlay" role="status">
						<p>{overlayText}</p>
						{showRetry ? (
							<button type="button" className="primary" onClick={retry}>
								<RotateCcw size={15} aria-hidden /> {t.desktopRetry}
							</button>
						) : null}
					</div>
				) : null}
			</div>

			<footer className="desktop-foot muted small">
				<p>{t.desktopTakeoverNote}</p>
				<p>{t.desktopHint}</p>
			</footer>
		</section>
	);
}
