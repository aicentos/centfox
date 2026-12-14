import { useEffect, useRef, useState, type ClipboardEvent, type DragEvent, type FormEvent, type KeyboardEvent } from "react";
import { ChevronDown, File as FileIcon, FolderOpen, Paperclip, RotateCcw, Send, Square, Wrench, X } from "lucide-react";
import { LazyMarkdown } from "./LazyMarkdown";
import { FileDrawer } from "./FileDrawer";
import { extractFilePaths } from "../lib/files";
import type {
	RemoteQuestionAnswer,
	RemoteToolCallSummary,
	RemoteTranscriptEntry,
} from "@centfox/remote-control";
import { prepareAttachment, type PromptAttachmentInput } from "../lib/attachments";
import { classifyError } from "../lib/errors";
import type { MessageKey } from "../lib/i18n";
import type { AppState, AppStore, QueuedPrompt } from "../lib/store";
import type { LiveToolCall } from "../lib/transcript";

interface SessionViewProps {
	readonly t: Record<MessageKey, string>;
	readonly state: AppState;
	readonly store: AppStore;
}

export function SessionView({ t, state, store }: SessionViewProps) {
	const scrollRef = useRef<HTMLDivElement>(null);
	// 文件抽屉：undefined=关闭，{path:undefined}=浏览根目录，{path}=直达预览。
	const [fileTarget, setFileTarget] = useState<{ path?: string } | undefined>();
	const { transcript, sessionState, activeSessionId } = state;
	const running = sessionState?.status === "running" || sessionState?.status === "thinking";

	// 新内容到达时贴底；用户上翻看历史时不打扰（距底 >240px 不滚）。
	useEffect(() => {
		const node = scrollRef.current;
		if (!node) return;
		if (node.scrollHeight - node.scrollTop - node.clientHeight < 240) {
			node.scrollTop = node.scrollHeight;
		}
	}, [transcript, state.question]);

	if (!activeSessionId) {
		return (
			<section className="session-view empty">
				<p className="muted">{t.selectSession}</p>
			</section>
		);
	}

	const active = state.sessions.find((session) => session.id === activeSessionId);

	return (
		<section className="session-view">
			<header className="session-head">
				<div className="session-head-title">
					<strong>{active?.title || active?.projectName || ""}</strong>
					<span className="muted small">
						{active?.projectName}
						{sessionState?.detail ? ` · ${sessionState.detail}` : ""}
						{sessionState?.contextPercent !== undefined
							? ` · ${t.contextUsed} ${Math.round(sessionState.contextPercent)}%`
							: ""}
					</span>
				</div>
				<button
					type="button"
					className="ghost files-btn"
					disabled={!store.canReadFiles}
					title={store.canReadFiles ? t.files : t.filesUnavailable}
					onClick={() => setFileTarget({})}
				>
					<FolderOpen size={15} aria-hidden /> {t.files}
				</button>
				<ModelPicker t={t} state={state} store={store} />
			</header>

			<div className="messages" ref={scrollRef}>
				{transcript.hasMoreHistory ? (
					<button
						type="button"
						className="ghost center"
						disabled={state.historyLoading}
						onClick={() => void store.loadOlderHistory()}
					>
						{state.historyLoading ? t.loadingHistory : t.loadOlder}
					</button>
				) : null}
				{state.historyLoading && transcript.entries.length === 0 ? (
					<p className="muted center">{t.loadingHistory}</p>
				) : null}
				{transcript.entries.map((entry) => (
					<EntryView
						key={entry.id}
						entry={entry}
						t={t}
						store={store}
						canFetchFull={state.deviceStatus?.toolResult === true}
						onOpenFile={store.canReadFiles ? (path) => setFileTarget({ path }) : undefined}
						queued={state.outbox.find((item) => `local-${item.id}` === entry.id)}
					/>
				))}
				{/* 排队条目乐观气泡被历史合并抵消等极端情况下，仍单独展示可取消。 */}
				{state.outbox
					.filter(
						(item) =>
							item.sessionId === activeSessionId &&
							!transcript.entries.some((entry) => entry.id === `local-${item.id}`),
					)
					.map((item) => (
						<div key={item.id} className="entry user">
							<div className="bubble-wrap">
								<div className="bubble">{item.text}</div>
								<QueuedBadge t={t} store={store} item={item} />
							</div>
						</div>
					))}
				{transcript.live ? (
					<div className="entry assistant live">
						{transcript.live.thinking ? (
							<details className="thinking" open={!transcript.live.text}>
								<summary>{t.thinking}</summary>
								<div className="thinking-body">{transcript.live.thinking}</div>
							</details>
						) : null}
						{transcript.live.toolCalls.map((call) => (
							<ToolBlock key={call.toolCallId} call={call} t={t} store={store} canFetchFull={false} />
						))}
						{transcript.live.text ? <LazyMarkdown content={transcript.live.text} className="md" /> : null}
						<span className="cursor" aria-hidden />
					</div>
				) : null}
				{sessionState?.error ? <SessionError t={t} message={sessionState.error.message} /> : null}
			</div>

			{fileTarget ? (
				<FileDrawer
					key={fileTarget.path ?? "browse"}
					t={t}
					store={store}
					initialPath={fileTarget.path}
					onClose={() => setFileTarget(undefined)}
				/>
			) : null}
			{state.question ? <QuestionPanel t={t} state={state} store={store} /> : null}
			<Composer t={t} state={state} store={store} running={running} />
		</section>
	);
}

/** 会话错误：能分类的连接类错误显示人话+诊断小字，其余保留桌面原文。 */
function SessionError({ t, message }: { readonly t: Record<MessageKey, string>; readonly message: string }) {
	const classified = classifyError(new Error(message));
	if (classified.kind === "unknown" || classified.kind === "remote") {
		return (
			<p className="error" role="alert">
				{t.sessionError}: {message}
			</p>
		);
	}
	const keys: Record<string, MessageKey> = {
		timeout: "errTimeout",
		"peer-offline": "errPeerOffline",
		"transport-closed": "errTransportClosed",
		"link-not-ready": "errLinkNotReady",
		replaced: "errReplaced",
		revoked: "errRevoked",
	};
	return (
		<p className="error" role="alert">
			{t.sessionError}: {t[keys[classified.kind]]}
			<small className="notice-detail">
				{t.diagLastError}: {classified.detail}
			</small>
		</p>
	);
}

/** 排队/发送中/失败徽标：失败可重试，排队与失败可取消。 */
function QueuedBadge({
	t,
	store,
	item,
}: {
	readonly t: Record<MessageKey, string>;
	readonly store: AppStore;
	readonly item: QueuedPrompt;
}) {
	return (
		<div className={`queued-badge ${item.status}`} role="status">
			<span>{item.status === "queued" ? t.queued : item.status === "sending" ? t.sending : t.sendFailedRetry}</span>
			{item.status === "failed" ? (
				<button type="button" className="queued-action" onClick={() => store.retryQueuedPrompt(item.id)}>
					<RotateCcw size={13} aria-hidden /> {t.retry}
				</button>
			) : null}
			{item.status !== "sending" ? (
				<button
					type="button"
					className="queued-action"
					onClick={() => store.cancelQueuedPrompt(item.id)}
					aria-label={t.cancelQueued}
				>
					<X size={13} aria-hidden /> {t.cancel}
				</button>
			) : null}
		</div>
	);
}

/** 已发送队列条目的附件缩略（历史条目不带附件信息，送达后只剩文字）。 */
function AttachmentChips({
	t,
	attachments,
	onRemove,
}: {
	readonly t: Record<MessageKey, string>;
	readonly attachments: readonly PromptAttachmentInput[];
	readonly onRemove?: (id: string) => void;
}) {
	if (attachments.length === 0) return null;
	return (
		<div className="attachment-chips">
			{attachments.map((attachment) => (
				<span key={attachment.id} className="attachment-chip" title={attachment.name}>
					{attachment.previewDataUrl ? (
						<img src={attachment.previewDataUrl} alt={attachment.name} />
					) : (
						<FileIcon size={14} aria-hidden />
					)}
					<span className="attachment-name">{attachment.name}</span>
					<span className="muted small">{Math.max(1, Math.round(attachment.size / 1024))} KB</span>
					{onRemove ? (
						<button
							type="button"
							className="attachment-remove"
							aria-label={`${t.attachRemove}: ${attachment.name}`}
							onClick={() => onRemove(attachment.id)}
						>
							<X size={13} aria-hidden />
						</button>
					) : null}
				</span>
			))}
		</div>
	);
}

function EntryView({
	entry,
	t,
	store,
	canFetchFull,
	onOpenFile,
	queued,
}: {
	readonly entry: RemoteTranscriptEntry;
	readonly t: Record<MessageKey, string>;
	readonly store: AppStore;
	readonly canFetchFull: boolean;
	readonly onOpenFile?: (path: string) => void;
	readonly queued?: QueuedPrompt;
}) {
	if (entry.kind === "user") {
		return (
			<div className="entry user">
				<div className="bubble-wrap">
					<div className="bubble">{entry.text}</div>
					{queued ? <AttachmentChips t={t} attachments={queued.attachments} /> : null}
					{queued ? <QueuedBadge t={t} store={store} item={queued} /> : null}
				</div>
			</div>
		);
	}
	if (entry.kind === "marker") {
		return <div className="entry marker">{entry.text}</div>;
	}
	return (
		<div className="entry assistant">
			{entry.thinking ? (
				<details className="thinking">
					<summary>{t.thinking}</summary>
					<div className="thinking-body">{entry.thinking}</div>
				</details>
			) : null}
			{entry.toolCalls.map((call) => (
				<ToolBlock key={call.toolCallId} call={call} t={t} store={store} canFetchFull={canFetchFull} />
			))}
			{entry.text ? <LazyMarkdown content={entry.text} className="md" /> : null}
			{onOpenFile && entry.text ? <FilePathChips text={entry.text} onOpenFile={onOpenFile} /> : null}
			{entry.error ? (
				<p className="error" role="alert">
					{entry.error}
				</p>
			) : null}
		</div>
	);
}

function ToolBlock({
	call,
	t,
	store,
	canFetchFull,
}: {
	readonly call: RemoteToolCallSummary | LiveToolCall;
	readonly t: Record<MessageKey, string>;
	readonly store: AppStore;
	readonly canFetchFull: boolean;
}) {
	const [open, setOpen] = useState(false);
	const [full, setFull] = useState<string | undefined>();
	const [fullState, setFullState] = useState<"idle" | "loading" | "failed">("idle");
	const phase = "phase" in call ? call.phase : undefined;
	const running = phase === "generating" || phase === "started" || phase === "updated" || phase === "phase";
	const status = call.isError || phase === "failed" ? t.toolFailed : running ? t.toolRunning : t.toolDone;
	const result = full ?? call.result;

	async function toggle() {
		const next = !open;
		setOpen(next);
		// 预览被截断时才值得拉全文；桌面没声明 toolResult 标志绝不发这个 method。
		if (next && canFetchFull && full === undefined && fullState === "idle" && (call.result?.length ?? 0) >= 500) {
			setFullState("loading");
			try {
				const text = await store.fetchToolResult(call.toolCallId);
				if (text !== undefined) setFull(text);
				else setFullState("failed");
			} catch {
				setFullState("failed");
			}
		}
	}

	return (
		<div className={`tool-block${call.isError ? " failed" : ""}`}>
			<button type="button" className="tool-head" onClick={() => void toggle()} aria-expanded={open}>
				<Wrench size={14} aria-hidden />
				<span className="tool-name">{"label" in call && call.label ? call.label : call.toolName}</span>
				<span className="muted small">
					{status}
					{call.durationMs !== undefined ? ` · ${(call.durationMs / 1000).toFixed(1)}s` : ""}
				</span>
				<ChevronDown size={14} aria-hidden className={open ? "flip" : ""} />
			</button>
			{open ? (
				<div className="tool-body">
					{call.args ? <pre>{call.args}</pre> : null}
					{result ? <pre>{result}</pre> : null}
					{fullState === "loading" ? <p className="muted small">{t.toolLoadingFull}</p> : null}
					{fullState === "failed" ? <p className="muted small">{t.toolFullUnavailable}</p> : null}
				</div>
			) : null}
		</div>
	);
}

function ModelPicker({ t, state, store }: SessionViewProps) {
	const current = state.sessionState?.modelKey;
	if (state.models.length === 0) {
		return <span className="muted small">{state.sessionState?.model ?? t.loadingModels}</span>;
	}
	return (
		<label className="model-picker">
			<span className="muted small">{t.model}</span>
			<select
				value={current ?? ""}
				onChange={(event) => {
					if (event.target.value) void store.configureModel(event.target.value).catch(() => undefined);
				}}
			>
				{current && !state.models.some((model) => model.key === current) ? (
					<option value={current}>{state.sessionState?.model ?? current}</option>
				) : null}
				{state.models.map((model) => (
					<option key={model.key} value={model.key}>
						{model.name} · {model.provider}
					</option>
				))}
			</select>
		</label>
	);
}

function QuestionPanel({ t, state, store }: SessionViewProps) {
	const question = state.question;
	const [selected, setSelected] = useState<Record<number, string[]>>({});
	const [custom, setCustom] = useState<Record<number, string>>({});
	const [busy, setBusy] = useState(false);
	if (!question) return null;

	function toggle(index: number, label: string, multi: boolean) {
		setSelected((prev) => {
			const current = prev[index] ?? [];
			if (multi) {
				return {
					...prev,
					[index]: current.includes(label) ? current.filter((entry) => entry !== label) : [...current, label],
				};
			}
			return { ...prev, [index]: [label] };
		});
	}

	async function submit(cancelled: boolean) {
		if (!question || busy) return;
		setBusy(true);
		try {
			const answers: RemoteQuestionAnswer[] = question.questions.map((item, index) => {
				const picked = selected[index] ?? [];
				const own = (custom[index] ?? "").trim();
				return { question: item.question, answers: own ? [...picked, own] : picked };
			});
			await store.respondQuestion(question.requestId, cancelled, cancelled ? [] : answers);
		} catch {
			// 失败时面板保留，用户可重试；连接状态在侧栏可见。
		} finally {
			setBusy(false);
		}
	}

	return (
		<div className="question-panel" role="group" aria-label={t.questionTitle}>
			<strong>{t.questionTitle}</strong>
			{question.questions.map((item, index) => (
				<fieldset key={`${item.header}-${index}`}>
					<legend>
						{item.header ? `${item.header} · ` : ""}
						{item.question}
					</legend>
					<div className="question-options">
						{item.options.map((option) => {
							const active = (selected[index] ?? []).includes(option.label);
							return (
								<button
									key={option.label}
									type="button"
									className={`option${active ? " active" : ""}`}
									aria-pressed={active}
									onClick={() => toggle(index, option.label, item.multiSelect === true)}
								>
									<span>{option.label}</span>
									{option.description ? <small>{option.description}</small> : null}
								</button>
							);
						})}
					</div>
					<input
						value={custom[index] ?? ""}
						onChange={(event) => setCustom((prev) => ({ ...prev, [index]: event.target.value }))}
						placeholder={t.questionCustomPlaceholder}
					/>
				</fieldset>
			))}
			<div className="question-actions">
				<button type="button" className="ghost" disabled={busy} onClick={() => void submit(true)}>
					{t.questionCancel}
				</button>
				<button type="button" className="primary" disabled={busy} onClick={() => void submit(false)}>
					{t.questionSubmit}
				</button>
			</div>
		</div>
	);
}

function Composer({
	t,
	state,
	store,
	running,
}: SessionViewProps & { readonly running: boolean }) {
	const [text, setText] = useState("");
	const [attachments, setAttachments] = useState<readonly PromptAttachmentInput[]>([]);
	const [attachError, setAttachError] = useState<string | undefined>();
	const [preparing, setPreparing] = useState(false);
	const [dragOver, setDragOver] = useState(false);
	const fileInputRef = useRef<HTMLInputElement>(null);
	const online = state.link.status === "online";
	// 离线/重连中可输入发送（排队等上线）；次标签/被顶替/已撤销时队列
	// 永远发不出去，禁用并靠侧栏状态说明，不假装排队。
	const queueable =
		state.tabRole !== "follower" &&
		state.tabRole !== "electing" &&
		state.link.status !== "replaced" &&
		state.link.status !== "revoked" &&
		state.link.status !== "failed";
	const currentModel = state.models.find((model) => model.key === state.sessionState?.modelKey);
	const modelNoImage =
		attachments.some((attachment) => attachment.kind === "image") &&
		currentModel !== undefined &&
		!currentModel.supportsImage;

	async function addFiles(files: readonly File[]): Promise<void> {
		if (files.length === 0 || !queueable) return;
		setPreparing(true);
		setAttachError(undefined);
		try {
			let next = attachments;
			for (const file of files) {
				const result = await prepareAttachment(file, next.length);
				if ("reject" in result) {
					setAttachError(
						result.reject === "too-many"
							? t.attachTooMany
							: result.reject === "empty"
								? t.attachEmpty.replace("{name}", result.name)
								: t.attachTooLarge.replace("{name}", result.name),
					);
					continue;
				}
				next = [...next, result.attachment];
			}
			setAttachments(next);
		} finally {
			setPreparing(false);
		}
	}

	function submit(event?: FormEvent) {
		event?.preventDefault();
		const value = text.trim();
		// 桌面要求 text 非空：纯附件先写一句话（与移动端一致）。
		if (!value || !queueable || preparing) return;
		store.sendPrompt(value, attachments);
		setText("");
		setAttachments([]);
		setAttachError(undefined);
	}

	function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
		if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
			event.preventDefault();
			submit();
		}
	}

	function onPaste(event: ClipboardEvent<HTMLTextAreaElement>) {
		const files = [...event.clipboardData.files];
		if (files.length === 0) return;
		event.preventDefault();
		void addFiles(files);
	}

	function onDrop(event: DragEvent<HTMLFormElement>) {
		event.preventDefault();
		setDragOver(false);
		void addFiles([...event.dataTransfer.files]);
	}

	return (
		<form
			className={`composer${dragOver ? " drag-over" : ""}`}
			onSubmit={submit}
			onDragOver={(event) => {
				event.preventDefault();
				setDragOver(true);
			}}
			onDragLeave={() => setDragOver(false)}
			onDrop={onDrop}
		>
			{!online && queueable ? (
				<p className="muted small composer-hint" role="status">
					{t.composerOfflineHint}
				</p>
			) : null}
			{attachError ? (
				<p className="error small composer-hint" role="alert">
					{attachError}
				</p>
			) : null}
			{attachments.length > 0 && !text.trim() ? (
				<p className="muted small composer-hint" role="status">
					{t.attachNeedText}
				</p>
			) : null}
			{modelNoImage ? (
				<p className="muted small composer-hint" role="status">
					{t.attachModelNoImage}
				</p>
			) : null}
			{dragOver ? (
				<p className="muted small composer-hint" role="status">
					{t.attachDrop}
				</p>
			) : null}
			<div className="composer-attachments">
				<AttachmentChips
					t={t}
					attachments={attachments}
					onRemove={(id) => setAttachments((prev) => prev.filter((entry) => entry.id !== id))}
				/>
			</div>
			<div className="composer-row">
				<button
					type="button"
					className="ghost attach-btn"
					disabled={!queueable || preparing}
					title={t.attachTitle}
					aria-label={t.attach}
					onClick={() => fileInputRef.current?.click()}
				>
					<Paperclip size={16} aria-hidden />
				</button>
				<input
					ref={fileInputRef}
					type="file"
					multiple
					hidden
					onChange={(event) => {
						void addFiles([...(event.target.files ?? [])]);
						event.target.value = "";
					}}
				/>
				<textarea
					value={text}
					onChange={(event) => setText(event.target.value)}
					onKeyDown={onKeyDown}
					onPaste={onPaste}
					placeholder={t.composerPlaceholder}
					rows={2}
					disabled={!queueable}
				/>
				{running ? (
					<button
						type="button"
						className="abort"
						onClick={() => void store.abortSession().catch(() => undefined)}
					>
						<Square size={15} aria-hidden /> {t.abort}
					</button>
				) : null}
				<button type="submit" className="primary send" disabled={!queueable || preparing || !text.trim()}>
					<Send size={15} aria-hidden /> {t.send}
				</button>
			</div>
		</form>
	);
}

/** 转写里疑似文件路径做成可点击 chip，点击 stat 探活后预览。 */
function FilePathChips({ text, onOpenFile }: { readonly text: string; readonly onOpenFile: (path: string) => void }) {
	const paths = extractFilePaths(text);
	if (paths.length === 0) return null;
	return (
		<div className="file-chips">
			{paths.map((path) => (
				<button key={path} type="button" className="file-chip" onClick={() => onOpenFile(path)}>
					<FolderOpen size={12} aria-hidden /> {path}
				</button>
			))}
		</div>
	);
}
