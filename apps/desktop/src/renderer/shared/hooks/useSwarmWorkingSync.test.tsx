// @vitest-environment jsdom
import { activeSessionAtom, isConversationBusyAtom } from "@shared/store/chat-atoms";
		session: {
			listSwarmWorking: () => snapshot,
			onSwarmWorkingChanged: (handler: typeof push) => {
				push = handler;
				return () => undefined;
			},
		},
	});
	const store = createStore();
	store.set(runningSessionPathsAtom, new Set(["/running"]));
	store.set(activeSessionAtom, { runtimeId: "runtime-1", cwd: "/work", sessionPath: "/queen" } as never);
	renderHook(() => useSwarmWorkingSync(), {
		wrapper: ({ children }: { children: ReactNode }) => <Provider store={store}>{children}</Provider>,
	});
	return { store, push: (paths: string[]) => act(() => push(paths)), busy: () => [...store.get(busySessionPathsAtom)] };
}

describe("useSwarmWorkingSync", () => {
	it("marks a session busy while its workers work, without counting it as running its own turn", async () => {
		const { store, push, busy } = setup(Promise.resolve(["/queen"]));
		await vi.waitFor(() => expect(busy()).toEqual(["/running", "/queen"]));
		expect(store.get(runningSessionPathsAtom).has("/queen")).toBe(false);
		push([]);
		expect(busy()).toEqual(["/running"]);
	});

	it("keeps the conversation input free while workers run, even though the session is busy for cleanup", async () => {
		const { store, push, busy } = setup(Promise.resolve([]));
		push(["/queen"]);
		expect(busy()).toContain("/queen");
		expect(store.get(isConversationBusyAtom)).toBe(false);
	});

	it("does not let a late snapshot undo a newer push", async () => {
		let answer: (paths: string[]) => void = () => undefined;
		const { push, busy } = setup(new Promise((resolve) => (answer = resolve)));
		push([]);
		await act(async () => answer(["/queen"]));
		expect(busy()).toEqual(["/running"]);
	});
});
