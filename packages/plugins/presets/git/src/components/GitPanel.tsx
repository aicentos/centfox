import { useActiveConversation, useActivityTab, useTranslation } from "@centfox-org/plugin-sdk";
import { Button, ButtonGroup, ButtonGroupItem } from "@centfox-org/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { countChanges, parseStatus } from "../git/parseStatus";
import { initRepo, resolveRepoRoot, statusPorcelain } from "../git/run";
import { getGitCommand, invalidateGitTabProbe, onRefreshSignal } from "../git/runtime";
import { isGitAvailable } from "../git/tab-visibility";
import { onReviewRequest, takeReviewRequest, turnFileGroups } from "../git/turnReview";
import type { StatusGroups } from "../git/types";
import { BranchBar } from "./BranchBar";
import { GitActions } from "./GitActions";
import { GitChanges } from "./GitChanges";
import { GraphView } from "./graph/GraphView";
import { GitIcon, RefreshIcon } from "./icons";
import { InitRepoCta } from "./InitRepoCta";
import { NoGitCta } from "./NoGitCta";
import type { ReviewFocus } from "./TurnReviewView";
import { TurnReviewView } from "./TurnReviewView";
import { useTurnReview } from "./useTurnReview";

type ViewTab = "review" | "changes" | "graph";

type State =
	| { kind: "loading" }
	| { kind: "no-cwd" }
	| { kind: "not-repo" }
	| { kind: "no-git" }
	| { kind: "ready"; root: string; groups: StatusGroups }
	| { kind: "error"; message: string };

export function GitPanel(): JSX.Element {
	const { cwd } = useActivityTab();
	const { t } = useTranslation();
	const [state, setState] = useState<State>({ kind: "loading" });
	const [view, setView] = useState<ViewTab>("changes");
	const [graphReloadToken, setGraphReloadToken] = useState(0);
	const [reviewFocus, setReviewFocus] = useState<ReviewFocus>({ path: null, token: 0 });
	const loadIdRef = useRef(0);
	const focusReview = useCallback((path: string, jump: boolean) => {
		setReviewFocus((prev) => ({ path, token: jump ? prev.token + 1 : prev.token }));
	}, []);
	// 面板跟着活动面板的工作空间走，本轮审阅还要看是哪个会话：同一目录的会话各有一份。
	const conversation = useActiveConversation();
	const review = useTurnReview({ id: conversation.id, cwd, sessionPath: conversation.sessionPath });
	const reviewKey = review?.key;

	// 会话里的 turn 卡点「审阅」或某个文件：切到本轮视图并定位到那个文件。
	// 面板可能是被这次点击才打开的，挂载时先领一次停放的请求。
	useEffect(() => {
		const claim = (): void => {
			const request = takeReviewRequest(reviewKey);
			if (!request) return;
			setView("review");
			if (request.path) focusReview(request.path, true);
		};
		claim();
		return onReviewRequest(claim);
	}, [reviewKey, focusReview]);

	// 本轮视图跟着审阅走：新一轮开始（或没有改动）时它消失，回到变更视图。
	const activeView: ViewTab = view === "review" && !review ? "changes" : view;
		<div className="git-panel flex h-full flex-col bg-panel">
			<div className="@container shrink-0 border-b border-border">
				<div className="flex h-11 items-center gap-2 px-2">
					{state.kind === "ready" ? (
						<>
							<ButtonGroup blur={false} aria-label={t("panel.views")}>
								{viewItems.map(({ key, label, count: n }) => (
									<ButtonGroupItem
										key={key}
										active={key === activeView}
										onClick={() => setView(key)}
										label={
											<span className="flex items-center gap-1.5">
												{label}
												{n ? <span className="text-[11px] tabular-nums text-muted-foreground">{n}</span> : null}
											</span>
										}
										className={`text-[12px] ${key === activeView ? "" : "text-muted-foreground"}`}
									/>
								))}
							</ButtonGroup>
							<ButtonGroup blur={false} className="ml-auto">
								<BranchBar root={state.root} />
								<GitActions root={state.root} onRefresh={handleRefresh} />
							</ButtonGroup>
						</>
					) : (
						<>
							<div className="flex items-center gap-2 pl-1 text-[13px] font-medium text-foreground">
								{!shadowReview && <GitIcon className="h-3.5 w-3.5 text-muted-foreground" />}
								{t(shadowReview ? "view.tabReview" : "panel.title")}
							</div>
							<Button type="button" variant="ghost" size="icon-xs" onClick={handleRefresh} title={t("action.refresh")} className="ml-auto">
								<RefreshIcon className="h-3.5 w-3.5" />
							</Button>
						</>
					)}
				</div>
			</div>

			{state.kind === "loading" && <div className="px-4 py-4 text-[12px] text-muted-foreground">{t("state.loading")}</div>}
			{state.kind === "no-cwd" && <div className="px-4 py-4 text-[12px] text-muted-foreground">{t("state.noCwd")}</div>}
			{state.kind === "error" && <div className="px-4 py-4 text-[12px] text-destructive">{state.message}</div>}
			{shadowReview ? (
				<TurnReviewView review={shadowReview} focus={reviewFocus} onFocus={focusReview} />
			) : (
				<>
					{state.kind === "not-repo" && <InitRepoCta onInit={handleInit} />}
					{state.kind === "no-git" && <NoGitCta onRecheck={load} />}
				</>
			)}
			{state.kind === "ready" &&
				(activeView === "graph" ? (
					<GraphView root={state.root} reloadToken={graphReloadToken} />
				) : activeView === "review" && review ? (
					<TurnReviewView review={review} focus={reviewFocus} onFocus={focusReview} />
				) : (
					<GitChanges root={state.root} groups={state.groups} onOpenGraph={() => setView("graph")} />
				))}
		</div>
	);
}
