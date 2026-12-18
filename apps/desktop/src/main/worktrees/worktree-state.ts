import { mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { getCentfoxHomePath } from "@centfox/action-rpc";
import { isInside, type PendingFile } from "./worktree-model.js";

/**
 * What the main process remembers about worktree sessions (ADR-0172), in
 * `~/.centfox/worktrees/state.json`:
 *
 * - `sessions`: run directory → project directory. Several places find a
 *   session's project from its cwd (`resolveSessionListCwd`) and must do so
 *   synchronously, so the mapping is kept here instead of asking git.
 * - `created`: worktrees Centfox created, with the branch it made and the commit
 *   it started from, so removing one can tell whether the branch is still empty;
 *   and whether the branch still waits for a name from the first message.
 * - `approvedSetup`: per repository, the hash of the `.centfox/worktrees.json`
 *   the user allowed to run.
 * - `applied`: per worktree, its last apply to the project directory: the tree it
 *   applied, so a later look can tell whether the worktree changed since.
 * - `snapshots`: per removed worktree, what it held when Centfox removed it, so a
 *   session that ran in it can bring it back.
 */

/**
 * Matching uses one spelling: native realpath expands Windows 8.3 short names
 * Git never reports. A removed worktree no longer exists to realpath, so expand
 * its nearest existing ancestor instead — otherwise forgetting or looking it up
 * by the short spelling misses the key stored while it existed.
 *
 * `sessions` keys are the exception: they keep the spelling the session ran
 * under, because that spelling is what the session shard directory is encoded
 * from. Rewriting it to the expanded form points the project's session list at
 * a shard that was never written, and the worktree's sessions vanish from it.
 * Lookups into `sessions` therefore compare through this function instead of
 * indexing by it.
 */
function keyOf(path: string): string {
	try {
		return realpathSync.native(path);
	} catch {
		const absolute = resolve(path);
		const rest: string[] = [];
		let ancestor = absolute;
		while (dirname(ancestor) !== ancestor) {
			rest.unshift(basename(ancestor));
			ancestor = dirname(ancestor);
			try {
				return join(realpathSync.native(ancestor), ...rest);
			} catch {
				// Keep walking up.
			}
		}
		return absolute;
	}
}

export interface CreatedWorktree {
	repo: string;
	branch: string;
	startCommit: string;
	createdBranch: boolean;
	/** Created on a placeholder branch that the first message renames. Cleared once renamed or tried. */
	autoName?: boolean;
	/** Checked out from this pull request. */
	pullRequest?: number;
}

export interface AppliedRecord {
	/** The worktree as a tree when it was applied. */
	tree: string;
	at: number;
	/** The repository's main checkout it was applied to. */
	projectRoot: string;
	/** Files the apply left for the user or an agent to merge. */
	pending: PendingFile[];
	/** Pending files remain and nobody was told yet that they were all dealt with. */
	awaiting: boolean;
	/** What the apply overwrote in the project directory, to undo it once; absent once undone. */
	undo?: ApplyUndoFile[];
}

/** One project-directory file an apply wrote or deleted. */
export interface ApplyUndoFile {
	/** Relative to the repository's main checkout. */
	path: string;
	/** Blob of the file before the apply (kept in the repository); null when it did not exist. */
	before: string | null;
	/** The file was executable before. */
	executable: boolean;
	/** Content id of what the apply left there; null when it deleted the file. */
	after: string | null;
}

/** A removed worktree's files, kept as a commit under a ref of its repository. */
export interface WorktreeSnapshot {
	/** The repository's main checkout; the ref lives there. */
	repo: string;
	/** `refs/centfox/snapshots/…`: keeps the commit (and the HEAD it sits on) from garbage collection. */
	ref: string;
	/** Commit of the worktree's files, uncommitted and untracked ones included; its parent is `head`. */
	commit: string;
	/** The commit the worktree had checked out. */
	head: string;
	/** The branch it had checked out; null when detached. */
	branch: string | null;
	at: number;
	/** What Centfox remembered about creating it, restored with it. */
	created?: CreatedWorktree;
}

interface WorktreeStateFile {
	version: 1;
	sessions: Record<string, string>;
	created: Record<string, CreatedWorktree>;
	approvedSetup: Record<string, string>;
	applied: Record<string, AppliedRecord>;
	snapshots: Record<string, WorktreeSnapshot>;
}

export function worktreesRoot(): string {
	return join(getCentfoxHomePath(), "worktrees");
}

function statePath(): string {
	return join(worktreesRoot(), "state.json");
}

let cache: { path: string; state: WorktreeStateFile } | null = null;

function empty(): WorktreeStateFile {
	return { version: 1, sessions: {}, created: {}, approvedSetup: {}, applied: {}, snapshots: {} };
}

function record(value: unknown): Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: {};
}

function pendingFile(value: unknown): PendingFile[] {
	const item = record(value);
	return typeof item.path === "string" && (item.kind === "conflict" || item.kind === "unmerged")
		? [{ path: item.path, kind: item.kind, contentId: typeof item.contentId === "string" ? item.contentId : null }]
		: [];
}

function undoFile(value: unknown): ApplyUndoFile[] {
	const item = record(value);
	const nullableString = (field: unknown): field is string | null => field === null || typeof field === "string";
	return typeof item.path === "string" && nullableString(item.before) && nullableString(item.after)
		? [{ path: item.path, before: item.before, executable: item.executable === true, after: item.after }]
		: [];
}

function createdWorktreeOf(value: unknown): CreatedWorktree | null {
	const item = record(value);
	if (typeof item.repo !== "string" || typeof item.branch !== "string" || typeof item.startCommit !== "string") {
		return null;
	}
	return {
		repo: item.repo,
		branch: item.branch,
		startCommit: item.startCommit,
		createdBranch: item.createdBranch === true,
		...(item.autoName === true ? { autoName: true } : {}),
		...(typeof item.pullRequest === "number" ? { pullRequest: item.pullRequest } : {}),
	};
}

function snapshotOf(value: unknown): WorktreeSnapshot | null {
	const item = record(value);
	if (
		typeof item.repo !== "string" ||
		typeof item.ref !== "string" ||
		typeof item.commit !== "string" ||
		typeof item.head !== "string" ||
		typeof item.at !== "number"
	) {
		return null;
	}
	const created = createdWorktreeOf(item.created);
	return {
		repo: item.repo,
		ref: item.ref,
		commit: item.commit,
		head: item.head,
		branch: typeof item.branch === "string" ? item.branch : null,
		at: item.at,
		...(created ? { created } : {}),
	};
}

function load(): WorktreeStateFile {
	const path = statePath();
	if (cache?.path === path) return cache.state;
	let state = empty();
	try {
		const raw = record(JSON.parse(readFileSync(path, "utf8")));
		state = {
			version: 1,
			sessions: Object.fromEntries(
				Object.entries(record(raw.sessions)).filter(
					(entry): entry is [string, string] => typeof entry[1] === "string",
				),
			),
			created: Object.fromEntries(
				Object.entries(record(raw.created)).flatMap(([key, value]) => {
					const created = createdWorktreeOf(value);
					return created ? [[key, created]] : [];
				}),
			),
			approvedSetup: Object.fromEntries(
				Object.entries(record(raw.approvedSetup)).filter(
					(entry): entry is [string, string] => typeof entry[1] === "string",
				),
			),
			applied: Object.fromEntries(
				Object.entries(record(raw.applied)).flatMap(([key, value]) => {
					const item = record(value);
					return typeof item.tree === "string" && typeof item.at === "number"
						? [
								[
									key,
									{
										tree: item.tree,
										at: item.at,
										projectRoot: typeof item.projectRoot === "string" ? item.projectRoot : "",
										pending: Array.isArray(item.pending) ? item.pending.flatMap(pendingFile) : [],
										awaiting: item.awaiting === true,
										...(Array.isArray(item.undo) ? { undo: item.undo.flatMap(undoFile) } : {}),
									},
								],
							]
						: [];
				}),
			),
			snapshots: Object.fromEntries(
				Object.entries(record(raw.snapshots)).flatMap(([key, value]) => {
					const snapshot = snapshotOf(value);
					return snapshot ? [[key, snapshot]] : [];
				}),
			),
		};
	} catch {
		// Missing or unreadable: start over. Losing it costs the session → project
		// mapping of worktree sessions, which only affects list refreshes.
	}
	cache = { path, state };
	return state;
}

function save(state: WorktreeStateFile): void {
	const path = statePath();
	mkdirSync(dirname(path), { recursive: true });
	const temp = `${path}.${process.pid}.tmp`;
	writeFileSync(temp, `${JSON.stringify(state, null, "\t")}\n`);
	renameSync(temp, path);
	cache = { path, state };
}

/** Remember that sessions of `projectCwd` run in `sessionCwd`, under that exact spelling. */
export function rememberWorktreeSession(sessionCwd: string, projectCwd: string): void {
	const state = load();
	const key = resolve(sessionCwd);
	if (state.sessions[key] === projectCwd) return;
	save({ ...state, sessions: { ...state.sessions, [key]: projectCwd } });
}

/**
 * Where the sessions of `projectCwd` that run in a worktree run, in the
 * spelling each session ran under — the shard holding its records is encoded
 * from that spelling, so it must not be normalized away here.
 */
export function worktreeSessionCwdsOf(projectCwd: string): string[] {
	const project = keyOf(projectCwd);
	return Object.entries(load().sessions)
		.filter(([, owner]) => keyOf(owner) === project)
		.map(([sessionCwd]) => sessionCwd);
}

/** The project a worktree session belongs to; undefined for any other cwd. */
export function projectCwdForWorktreeSession(sessionCwd: string): string | undefined {
	const sessions = load().sessions;
	const exact = sessions[resolve(sessionCwd)];
	if (exact !== undefined) return exact;
	// The caller may spell the same directory the other way (Git's long name
	// for a session remembered by its 8.3 short name, or the reverse).
	const key = keyOf(sessionCwd);
	return Object.entries(sessions).find(([remembered]) => keyOf(remembered) === key)?.[1];
}

/** The project whose sessions run in this worktree; undefined when none ever did. */
export function projectOfWorktree(worktreePath: string): string | undefined {
	return Object.entries(load().sessions).find(([sessionCwd]) => isInside(keyOf(worktreePath), keyOf(sessionCwd)))?.[1];
}

export function rememberCreatedWorktree(worktreePath: string, created: CreatedWorktree): void {
	const state = load();
	save({ ...state, created: { ...state.created, [keyOf(worktreePath)]: created } });
}

/** Every worktree Centfox created and has not seen removed. */
export function createdWorktrees(): Array<[worktreePath: string, created: CreatedWorktree]> {
	return Object.entries(load().created);
}

export function createdWorktree(worktreePath: string): CreatedWorktree | undefined {
	return load().created[keyOf(worktreePath)];
}

export function updateCreatedWorktree(worktreePath: string, patch: Partial<CreatedWorktree>): void {
	const state = load();
	const current = state.created[keyOf(worktreePath)];
	if (!current) return;
	const next = { ...current, ...patch };
	if (!next.autoName) delete next.autoName;
	save({ ...state, created: { ...state.created, [keyOf(worktreePath)]: next } });
}

/** The worktree `sessionCwd` runs in when its branch still waits for a name; synchronous, for the prompt path. */
export function autoNamedWorktreeOf(sessionCwd: string): string | undefined {
	for (const [path, created] of Object.entries(load().created)) {
		if (created.autoName && isInside(keyOf(path), keyOf(sessionCwd))) return path;
	}
	return undefined;
}

/**
 * Drop what Centfox remembered about creating a removed worktree. Which project its
 * sessions belong to stays: they keep their place in the project's list, where
 * opening one explains the worktree is gone and offers to delete it.
 */
export function forgetWorktree(worktreePath: string): void {
	const state = load();
	const { [keyOf(worktreePath)]: _dropped, ...created } = state.created;
	const { [keyOf(worktreePath)]: _applied, ...applied } = state.applied;
	save({ ...state, created, applied });
}

export function rememberApplied(worktreePath: string, applied: AppliedRecord): void {
	const state = load();
	save({ ...state, applied: { ...state.applied, [keyOf(worktreePath)]: applied } });
}

export function appliedRecordOf(worktreePath: string): AppliedRecord | undefined {
	return load().applied[keyOf(worktreePath)];
}

/** Worktrees whose last apply left files to merge and nobody was told they are done. */
export function awaitingMerges(): Array<[worktreePath: string, applied: AppliedRecord]> {
	return Object.entries(load().applied).filter(([, applied]) => applied.awaiting);
}

export function settleMerge(worktreePath: string): void {
	const state = load();
	const current = state.applied[keyOf(worktreePath)];
	if (!current?.awaiting) return;
	save({ ...state, applied: { ...state.applied, [keyOf(worktreePath)]: { ...current, awaiting: false } } });
}

/** Forget the last apply after it was undone: the project directory no longer has the worktree's changes. */
export function forgetApplied(worktreePath: string): void {
	const state = load();
	if (!state.applied[keyOf(worktreePath)]) return;
	const { [keyOf(worktreePath)]: _dropped, ...applied } = state.applied;
	save({ ...state, applied });
}

export function approvedSetupHash(repo: string): string | undefined {
	return load().approvedSetup[keyOf(repo)];
}

export function approveSetup(repo: string, hash: string): void {
	const state = load();
	save({ ...state, approvedSetup: { ...state.approvedSetup, [keyOf(repo)]: hash } });
}

export function rememberSnapshot(worktreePath: string, snapshot: WorktreeSnapshot): void {
	const state = load();
	save({ ...state, snapshots: { ...state.snapshots, [keyOf(worktreePath)]: snapshot } });
}

/** What a removed worktree held; undefined when Centfox kept nothing of it. */
export function worktreeSnapshotOf(worktreePath: string): WorktreeSnapshot | undefined {
	return load().snapshots[keyOf(worktreePath)];
}

/** The snapshot of the removed worktree `sessionCwd` ran in, with that worktree's path. */
export function snapshotForSessionCwd(
	sessionCwd: string,
): { worktreePath: string; snapshot: WorktreeSnapshot } | undefined {
	for (const [worktreePath, snapshot] of Object.entries(load().snapshots)) {
		if (isInside(keyOf(worktreePath), keyOf(sessionCwd))) return { worktreePath, snapshot };
	}
	return undefined;
}

export function forgetSnapshot(worktreePath: string): void {
	const state = load();
	if (!state.snapshots[keyOf(worktreePath)]) return;
	const { [keyOf(worktreePath)]: _dropped, ...snapshots } = state.snapshots;
	save({ ...state, snapshots });
}

/** Test hook: read the file again on next access. */
export function resetWorktreeStateCache(): void {
	cache = null;
}
