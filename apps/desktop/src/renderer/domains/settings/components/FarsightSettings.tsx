import { Button, Switch } from "@centfox-org/ui";
import { MotionSelect, SettingRow, SettingSection, SettingsPageShellView } from "@centfox-org/theme-ui/settings";
import { useNavigate } from "@tanstack/react-router";
import type { SpeechInputStatus } from "@preload/api";
import { useTranslation } from "react-i18next";
import { useCallback, useEffect, useRef, useState } from "react";
import {
	computeDownloadSpeed,
	type DownloadSpeedSample,
	FARSIGHT_MODELS,
	type FarsightMirrorMode,
	formatDownloadSpeed,
	modelDownloadDir,
	readFarsightMirrorMode,
	reconcileFarsightDownloads,
	resolveMirror,
	resolveModelFiles,
	writeFarsightMirrorMode,
} from "../farsight/model-library";
import { SETTINGS_SECTION } from "../registry";
import { useSettingsPageHeader } from "./useSettingsPageHeader";

type Mode = "drive" | "guide" | "dry-run";
type SttEngine = "stream" | "local" | "duplex";
type ControlTarget = "own-window" | "frontmost";

interface FarsightPrefs {
	visionModel: string;
	mode: Mode;
	sttEngine: SttEngine;
	ttsOn: boolean;
	screenControl: boolean;
	controlTarget: ControlTarget;
	duplex: boolean;
	collapsed: boolean;
	hidden: boolean;
}

const PREF_KEYS = {
	visionModel: "centfox.farsight.vision-model",
	mode: "centfox.farsight.mode",
	sttEngine: "centfox.farsight.stt-engine",
	ttsOn: "centfox.farsight.tts",
	screenControl: "centfox.farsight.screen-control",
	duplex: "centfox.farsight.duplex",
	collapsed: "centfox.farsight.collapsed",
	hidden: "centfox.farsight.hidden",
} as const;
const PREFS_EVENT = "centfox:farsight-prefs-changed";

function readPrefs(): FarsightPrefs {
	const get = (key: string): string | null => {
		try {
			return window.localStorage.getItem(key);
		} catch {
			return null;
		}
	};
	const bool = (key: string, fallback: boolean): boolean => (get(key) === null ? fallback : get(key) !== "0");
	const mode = get(PREF_KEYS.mode);
	const stt = get(PREF_KEYS.sttEngine);
	const target = get(PREF_KEYS.controlTarget);
	return {
		visionModel: get(PREF_KEYS.visionModel) || "builtin-local:qwen2.5-vl-7b",
		mode: mode === "guide" || mode === "dry-run" ? mode : "drive",
		sttEngine: stt === "local" || stt === "duplex" ? stt : "stream",
		ttsOn: bool(PREF_KEYS.ttsOn, true),
		screenControl: bool(PREF_KEYS.screenControl, true),
		controlTarget: target === "frontmost" ? "frontmost" : "own-window",
		duplex: bool(PREF_KEYS.duplex, false),
		collapsed: bool(PREF_KEYS.collapsed, true),
		hidden: bool(PREF_KEYS.hidden, false),
	};
}

function writePrefs(patch: Partial<FarsightPrefs>): void {
	const put = (key: string, value: string): void => {
		try {
			window.localStorage.setItem(key, value);
		} catch {
			// ignore
		}
	};
	if (patch.visionModel !== undefined) put(PREF_KEYS.visionModel, patch.visionModel);
	if (patch.mode !== undefined) put(PREF_KEYS.mode, patch.mode);
	if (patch.sttEngine !== undefined) put(PREF_KEYS.sttEngine, patch.sttEngine);
	if (patch.ttsOn !== undefined) put(PREF_KEYS.ttsOn, patch.ttsOn ? "1" : "0");
	if (patch.screenControl !== undefined) put(PREF_KEYS.screenControl, patch.screenControl ? "1" : "0");
	if (patch.controlTarget !== undefined) put(PREF_KEYS.controlTarget, patch.controlTarget);
	if (patch.duplex !== undefined) put(PREF_KEYS.duplex, patch.duplex ? "1" : "0");
	if (patch.collapsed !== undefined) put(PREF_KEYS.collapsed, patch.collapsed ? "1" : "0");
	if (patch.hidden !== undefined) put(PREF_KEYS.hidden, patch.hidden ? "1" : "0");
	const next = readPrefs();
	try {
		window.dispatchEvent(new CustomEvent(PREFS_EVENT, { detail: next }));
	} catch {
		// ignore
	}
}

interface PermissionState {
	microphone: "granted" | "denied" | "unknown";
	accessibility: "granted" | "denied" | "unknown";
	screenRecording: "granted" | "denied" | "unknown";
}

const MODELS = FARSIGHT_MODELS;

const MODEL_STATE_KEY = "centfox.farsight.model-downloads";

function readModelStates(): Record<string, string> {
	try {
		const raw = window.localStorage.getItem(MODEL_STATE_KEY);
		return raw ? (JSON.parse(raw) as Record<string, string>) : {};
	} catch {
		return {};
	}
}

function writeModelStates(states: Record<string, string>): void {
	try {
		window.localStorage.setItem(MODEL_STATE_KEY, JSON.stringify(states));
	} catch {
		// ignore
	}
}

export function FarsightSettings(): JSX.Element {
	const { t } = useTranslation("settings");
	const [ollamaModels, setOllamaModels] = useState<string[]>([]);
	const [mirrorMode, setMirrorMode] = useState<FarsightMirrorMode>(readFarsightMirrorMode);
	const [busyModel, setBusyModel] = useState<string | null>(null);

	const refreshPermissions = useCallback(async () => {
		try {
			const snapshot = await window.centfox.permissions.checkAll();
			setPermissions({
				microphone: snapshot.microphone ?? "unknown",
				accessibility: snapshot.accessibility,
				screenRecording: snapshot.screenRecording,
			});
		} catch {
			setPermissions({ microphone: "unknown", accessibility: "unknown", screenRecording: "unknown" });
		}
		try {
			const speech = window.centfox.speechInput;
			if (speech) setSpeechStatus(await speech.getStatus());
		} catch {
			// 语音输入在当前平台未编入时保持未知。
		}
	}, []);

	useEffect(() => {
		let cancelled = false;
		let inFlight = false;
		const probeHealth = async (): Promise<void> => {
			if (inFlight) return;
			inFlight = true;
			try {
				await Promise.all(
					MODELS.filter((model) => Boolean(model.healthUrl)).map(async (model) => {
						let ok = false;
						try {
							const controller = new AbortController();
							const timer = window.setTimeout(() => controller.abort(), 800);
							try {
								const response = await fetch(model.healthUrl ?? "", { signal: controller.signal });
								ok = response.ok;
							} finally {
								window.clearTimeout(timer);
							}
						} catch {
							ok = false;
						}
						if (!cancelled) {
							setHealth((prev) => (prev[model.id] === ok ? prev : { ...prev, [model.id]: ok }));
						}
					}),
				);
			} finally {
				inFlight = false;
			}
		};
		void probeHealth();
		const healthTimer = window.setInterval(() => void probeHealth(), 5000);
		const onFocus = (): void => void probeHealth();
		window.addEventListener("focus", onFocus);
		return () => {
			cancelled = true;
			window.clearInterval(healthTimer);
			window.removeEventListener("focus", onFocus);
		};
	}, []);

	useEffect(() => {
		let cancelled = false;
		void (async () => {
			try {
				const controller = new AbortController();
				const timer = window.setTimeout(() => controller.abort(), 1200);
				try {
					const response = await fetch("http://127.0.0.1:11434/api/tags", {
						method: "GET",
						signal: controller.signal,
					});
					if (!response.ok) return;
					const payload = (await response.json()) as { models?: Array<{ name?: string; model?: string }> };
					const names: string[] = [];
					for (const entry of payload.models ?? []) {
						const name = typeof entry.name === "string" ? entry.name : entry.model ?? "";
						if (!name || !/(?:vl|vision|llava|moondream|minicpm-v)/i.test(name) || names.includes(name)) continue;
						names.push(name);
					}
					if (!cancelled) setOllamaModels(names.sort());
				} finally {
					window.clearTimeout(timer);
				}
			} catch {
				// Ollama 未运行时不展示额外选项。
			}
		})();
		return () => {
			cancelled = true;
		};
	}, []);

	useEffect(() => {
		let inFlight = false;
		const refresh = (): void => {
			if (inFlight) return;
			inFlight = true;
			void refreshPermissions().finally(() => {
				inFlight = false;
			});
		};
		refresh();
		const onFocus = (): void => refresh();
		const onVisibility = (): void => {
			if (document.visibilityState === "visible") refresh();
		};
		window.addEventListener("focus", onFocus);
	const permissionTone = (status: PermissionState["accessibility"]): string =>
		status === "granted" ? "text-emerald-400" : "text-amber-400";
	const speechLabel = (): string => {
		if (!speechStatus) return t("farsight.permission.speechUnknown");
		switch (speechStatus.phase) {
			case "ready":
				return t("farsight.permission.speechReady");
			case "loading":
			case "listening":
			case "stopping":
				return t("farsight.permission.speechLoading");
			case "unsupported":
				return t("farsight.permission.speechUnsupported");
			case "unavailable":
				return t("farsight.permission.speechUnavailable");
			default:
				return t("farsight.permission.speechError", { code: speechStatus.errorCode ?? "unknown" });
		}
	};
	const speechTone = (): string => {
		if (!speechStatus) return "text-muted-foreground";
		if (speechStatus.phase === "ready" || speechStatus.phase === "listening") return "text-emerald-400";
		if (speechStatus.phase === "loading" || speechStatus.phase === "stopping") return "text-amber-400";
		return "text-amber-400";
	};
	const modelStateTone = (state: string): string => {
		if (state === "downloaded") return "text-emerald-400";
		if (state === "failed") return "text-destructive";
		return "text-muted-foreground";
	};

	return (
		<SettingsPageShellView>
			<SettingSection
				section={SETTINGS_SECTION["farsight-permissions"]}
				title={t(SETTINGS_SECTION["farsight-permissions"].titleKey)}
			>
				<SettingRow title={t("farsight.permission.mic")} description={t("farsight.permission.micHint")}>
					<div className="flex items-center gap-2">
						<span className={`text-[12px] ${permissionTone(permissions.microphone)}`}>
							{permLabel(permissions.microphone)}
						</span>
						{permissions.microphone !== "granted" && (
							<Button
								type="button"
								variant="field"
								size="sm"
								onClick={() => void window.centfox.permissions.openPane("microphone")}
							>
								{t("farsight.permission.openMicrophone")}
							</Button>
						)}
					</div>
				</SettingRow>
import { Button, Switch } from "@centfox-org/ui";
import { MotionSelect, SettingRow, SettingSection, SettingsPageShellView } from "@centfox-org/theme-ui/settings";
import { useNavigate } from "@tanstack/react-router";
import type { SpeechInputStatus } from "@preload/api";
				</SettingRow>
			</SettingSection>

			<SettingSection
				section={SETTINGS_SECTION["farsight-brain"]}
				title={t(SETTINGS_SECTION["farsight-brain"].titleKey)}
			>
				<SettingRow
					title={t("farsight.brain.model")}
					description={t("farsight.brain.modelHint")}
					border={false}
				>
					<MotionSelect
						value={prefs.visionModel}
						onValueChange={(visionModel) => update({ visionModel })}
						options={[
							{ value: "builtin-local:qwen2.5-vl-7b", label: t("farsight.brain.builtin") },
							{ value: "local-ollama", label: t("farsight.brain.ollama") },
							...ollamaModels.map((name) => ({
								value: `local-ollama:${name}`,
								label: `${t("farsight.brain.ollama")} · ${name}`,
							})),
							...(prefs.visionModel &&
							!["builtin-local:qwen2.5-vl-7b", "local-ollama", ...ollamaModels.map((name) => `local-ollama:${name}`)].includes(
								prefs.visionModel,
							)
								? [{ value: prefs.visionModel, label: prefs.visionModel }]
								: []),
						]}
						triggerClassName="min-w-[150px]"
						aria-label={t("farsight.brain.model")}
					/>
				</SettingRow>
			</SettingSection>

			<SettingSection
				section={SETTINGS_SECTION["farsight-prefs"]}
				title={t(SETTINGS_SECTION["farsight-prefs"].titleKey)}
			>
				<SettingRow title={t("farsight.prefs.mode")}>
					<MotionSelect
						value={prefs.mode}
						onValueChange={(next) => update({ mode: next as Mode })}
						options={[
							{ value: "drive", label: t("farsight.prefs.modeDrive") },
							{ value: "guide", label: t("farsight.prefs.modeGuide") },
							{ value: "dry-run", label: t("farsight.prefs.modeDryRun") },
						]}
						triggerClassName="min-w-[150px]"
						aria-label={t("farsight.prefs.mode")}
					/>
				</SettingRow>
				<SettingRow title={t("farsight.prefs.stt")}>
					<MotionSelect
						value={prefs.sttEngine}
						onValueChange={(next) =>
							update({ sttEngine: next as SttEngine, duplex: next === "duplex" })
						}
						options={[
							{ value: "stream", label: t("farsight.prefs.sttStream") },
							{ value: "local", label: t("farsight.prefs.sttLocal") },
							{ value: "duplex", label: t("farsight.prefs.sttDuplex") },
						]}
						triggerClassName="min-w-[150px]"
						aria-label={t("farsight.prefs.stt")}
					/>
				</SettingRow>
				<SettingRow title={t("farsight.prefs.screenControl")}>
					<Switch
						checked={prefs.screenControl}
						onCheckedChange={(screenControl) => update({ screenControl })}
						aria-label={t("farsight.prefs.screenControl")}
					/>
				</SettingRow>
				<SettingRow title={t("farsight.prefs.controlTarget")}>
					<MotionSelect
						value={prefs.controlTarget}
						onValueChange={(next) => update({ controlTarget: next as ControlTarget })}
						options={[
							{ value: "own-window", label: t("farsight.prefs.controlTargetOwn") },
							{ value: "frontmost", label: t("farsight.prefs.controlTargetFrontmost") },
						]}
						triggerClassName="min-w-[150px]"
						aria-label={t("farsight.prefs.controlTarget")}
					/>
				</SettingRow>				<SettingRow title={t("farsight.prefs.duplex")}>
					<Switch
						checked={prefs.duplex}
						onCheckedChange={(duplex) => update({ duplex })}
						aria-label={t("farsight.prefs.duplex")}
					/>
				</SettingRow>
				<SettingRow title={t("farsight.prefs.tts")}>
					<Switch
						checked={prefs.ttsOn}
						onCheckedChange={(ttsOn) => update({ ttsOn })}
						aria-label={t("farsight.prefs.tts")}
					/>
				</SettingRow>
				<SettingRow
					title={t("farsight.prefs.capsule")}
					description={t("farsight.prefs.capsuleHint")}
					border={false}
				>
					<MotionSelect
						value={prefs.hidden ? "hidden" : prefs.collapsed ? "orb" : "expanded"}
						onValueChange={(shape) =>
							update({ hidden: shape === "hidden", collapsed: shape !== "expanded" })
						}
						options={[
							{ value: "expanded", label: t("farsight.prefs.capsuleExpanded") },
							{ value: "orb", label: t("farsight.prefs.capsuleOrb") },
							{ value: "hidden", label: t("farsight.prefs.capsuleHidden") },
						]}
						triggerClassName="min-w-[150px]"
						aria-label={t("farsight.prefs.capsule")}
					/>
				</SettingRow>
			</SettingSection>

			<SettingSection
				section={SETTINGS_SECTION["farsight-models"]}
				title={t(SETTINGS_SECTION["farsight-models"].titleKey)}
			>
				<SettingRow title={t("farsight.models.mirror")} description={t("farsight.models.mirrorHint")}>
					<MotionSelect
						value={mirrorMode}
						onValueChange={(next) => {
							const mode: FarsightMirrorMode = next === "cn" || next === "direct" ? next : "auto";
							setMirrorMode(mode);
							writeFarsightMirrorMode(mode);
						}}
						options={[
							{ value: "auto", label: t("farsight.models.mirrorAuto") },
							{ value: "cn", label: t("farsight.models.mirrorCn") },
							{ value: "direct", label: t("farsight.models.mirrorDirect") },
						]}
						triggerClassName="min-w-[150px]"
						aria-label={t("farsight.models.mirror")}
					/>
				</SettingRow>
				{MODELS.map((model, index) => {
					const state = modelStates[model.id] ?? (model.bundled ? "bundled" : "idle");
					const downloadable = !model.bundled;
					const modelProgress = progress[model.id];
					const busy = busyModel === model.id;
					return (
						<SettingRow
							key={model.id}
							title={model.name}
							description={`${tx(model.roleKey)} · ${tx(model.tierKey)}`}
							border={index < MODELS.length - 1}
						>
							<div className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1">
								{health[model.id] && (
									<span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-400">
										{t("farsight.models.running")}
									</span>
								)}
								<span className={`text-[12px] ${modelStateTone(state)}`}>
									{tx(`farsight.models.state.${state}`)}
								</span>
								{(state === "downloading" || state === "paused") &&
									modelProgress &&
									modelProgress.total > 0 && (
										<span className="text-[11px] text-muted-foreground">
											{Math.round(modelProgress.received / 1048576)} /{" "}
											{Math.round(modelProgress.total / 1048576)} MB
											{speeds[model.id] ? ` · ${formatDownloadSpeed(speeds[model.id])}` : ""}
										</span>
									)}
								{downloadable &&
									state !== "downloaded" &&
									state !== "downloading" &&
									state !== "paused" &&
									state !== "failed" && (
										<Button
											type="button"
											variant="primary"
											size="sm"
											disabled={busy}
											onClick={() => void downloadModel(model)}
										>
											{t("farsight.models.download")}
										</Button>
									)}
								{downloadable && state === "downloading" && (
									<>
										<Button
											type="button"
											variant="field"
											size="sm"
											disabled={busy}
											onClick={() => void pauseModel(model.id)}
										>
											{t("farsight.models.pause")}
										</Button>
										<Button
											type="button"
											variant="ghost"
											size="sm"
											disabled={busy}
											onClick={() => void cancelModel(model.id)}
										>
											{t("farsight.models.cancel")}
										</Button>
									</>
								)}
								{downloadable && state === "paused" && (
									<Button
										type="button"
										variant="primary"
										size="sm"
										disabled={busy}
										onClick={() => void resumeModel(model.id)}
									>
										{t("farsight.models.resume")}
									</Button>
								)}
								{downloadable && state === "failed" && (
									<>
										<Button
											type="button"
											variant="primary"
											size="sm"
											disabled={busy || downloadsFor(model.id).length === 0}
											onClick={() => void resumeModel(model.id)}
										>
											{t("farsight.models.retry")}
										</Button>
										<Button
											type="button"
											variant="destructive"
											size="sm"
											disabled={busy}
											onClick={() => void removeModel(model.id)}
										>
											{t("farsight.models.remove")}
										</Button>
									</>
								)}
								{downloadable && state === "downloaded" && (
									<>
										<Button
											type="button"
											variant="field"
											size="sm"
											disabled={busy}
											onClick={() => revealModel(model.id)}
										>
											{t("farsight.models.reveal")}
										</Button>
										<Button
											type="button"
											variant="destructive"
											size="sm"
											disabled={busy}
											onClick={() => void removeModel(model.id)}
										>
											{t("farsight.models.remove")}
										</Button>
									</>
								)}
							</div>
						</SettingRow>
					);
				})}
			</SettingSection>
		</SettingsPageShellView>
	);
}
