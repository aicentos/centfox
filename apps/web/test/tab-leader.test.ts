import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type TabChannel, TabLeaderElection, type TabRole, tabChannelName } from "../src/lib/tab-leader";

/**
 * 假 BroadcastChannel 总线：同频道同步投递给其他成员（真实 BC 是异步
 * 任务队列，同步投递更严苛——裁决靠窗口而非投递时序，应同样成立）。
 * 可静默单个成员模拟标签冻结/崩溃（消息收发全断、心跳停发）。
 */
class FakeBus {
	private readonly members = new Set<FakeChannel>();

	channel(): TabChannel {
		const channel = new FakeChannel(this);
		this.members.add(channel);
		return channel;
	}

	deliver(from: FakeChannel, message: unknown): void {
		if (from.muted) return;
		for (const member of [...this.members]) {
			if (member !== from && !member.muted) member.receive(message);
		}
	}

	remove(channel: FakeChannel): void {
		this.members.delete(channel);
	}
}

class FakeChannel implements TabChannel {
	muted = false;
	private listener: ((message: unknown) => void) | undefined;

	constructor(private readonly bus: FakeBus) {}

	postMessage(message: unknown): void {
		this.bus.deliver(this, message);
	}
	onMessage(listener: (message: unknown) => void): () => void {
		this.listener = listener;
		return () => {
			this.listener = undefined;
		};
	}
	close(): void {
		this.bus.remove(this);
	}
	receive(message: unknown): void {
		this.listener?.(message);
	}
}

interface Tab {
	election: TabLeaderElection;
	channel: FakeChannel;
	roles: TabRole[];
	unpaired: number;
}

function makeTab(bus: FakeBus, tabId: string): Tab {
	const channel = bus.channel() as FakeChannel;
	const tab: Tab = {
		channel,
		roles: [],
		unpaired: 0,
		election: undefined as unknown as TabLeaderElection,
	};
	tab.election = new TabLeaderElection({
		channel,
		tabId,
		onRoleChange: (role) => tab.roles.push(role),
		onUnpaired: () => {
			tab.unpaired += 1;
		},
	});
	return tab;
}

/** 探活 250 + claim 250，推进 600 足够走完一轮选举。 */
function settleElection(): void {
	vi.advanceTimersByTime(600);
}

function leaderCount(tabs: Tab[]): number {
	return tabs.filter((tab) => tab.election.currentRole === "leader").length;
}

describe("tabChannelName", () => {
	it("含哈希后缀、不泄露 pairingId 明文、不同配对不同频道", () => {
		const name = tabChannelName("pairing-id-1234567890");
		expect(name).not.toContain("pairing-id-1234567890");
		expect(name).toMatch(/^centfox-web-tab-v1-[0-9a-f]{32}$/);
		expect(tabChannelName("pairing-id-1234567890")).toBe(name);
		expect(tabChannelName("pairing-id-0987654321")).not.toBe(name);
	});
});

describe("TabLeaderElection", () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	it("单标签探活无应答后 claim 成为主标签", () => {
		const bus = new FakeBus();
		const a = makeTab(bus, "tab-a");
		a.election.start();
		expect(a.election.currentRole).toBe("electing");
		settleElection();
		expect(a.election.currentRole).toBe("leader");
		expect(a.roles).toEqual(["electing", "leader"]);
	});

	it("后开标签探活得到应答做次标签，不抢连接", () => {
		const bus = new FakeBus();
		const a = makeTab(bus, "tab-a");
		a.election.start();
		settleElection();
		expect(a.election.currentRole).toBe("leader");

		const b = makeTab(bus, "tab-b");
		b.election.start();
		// 探活应答同步到达，立刻定为次标签，不必等窗口。
		expect(b.election.currentRole).toBe("follower");
		expect(b.election.currentLeaderId).toBe("tab-a");
		vi.advanceTimersByTime(10_000);
		expect(a.election.currentRole).toBe("leader");
		expect(b.election.currentRole).toBe("follower");
		expect(leaderCount([a, b])).toBe(1);
	});

	it("两标签同时启动按 tabId 字典序裁决，不双主", () => {
		const bus = new FakeBus();
		const b = makeTab(bus, "tab-b");
		const a = makeTab(bus, "tab-a");
		// tab-b 先启动，但 claim 裁决只看 tabId，tab-a 胜。
		b.election.start();
		a.election.start();
		settleElection();
		expect(a.election.currentRole).toBe("leader");
		expect(b.election.currentRole).toBe("follower");
		expect(b.election.currentLeaderId).toBe("tab-a");
		vi.advanceTimersByTime(10_000);
		expect(leaderCount([a, b])).toBe(1);
	});

	it("三标签同时启动只出一个主标签", () => {
		const bus = new FakeBus();
		const tabs = [makeTab(bus, "tab-c"), makeTab(bus, "tab-a"), makeTab(bus, "tab-b")];
		for (const tab of tabs) tab.election.start();
		settleElection();
		expect(leaderCount(tabs)).toBe(1);
		expect(tabs[1].election.currentRole).toBe("leader");
		for (const tab of tabs) {
			if (tab !== tabs[1]) expect(tab.election.currentLeaderId).toBe("tab-a");
		}
	});

	it("一键接管：主标签让位进次状态，接管者晋升", () => {
		const bus = new FakeBus();
		const a = makeTab(bus, "tab-a");
		a.election.start();
		settleElection();
		const b = makeTab(bus, "tab-b");
		b.election.start();
		expect(b.election.currentRole).toBe("follower");

		b.election.takeover();
		expect(b.election.currentRole).toBe("leader");
		expect(a.election.currentRole).toBe("follower");
		expect(a.election.currentLeaderId).toBe("tab-b");
		vi.advanceTimersByTime(10_000);
		expect(leaderCount([a, b])).toBe(1);
		// 让位后还能再接管回来。
		a.election.takeover();
		expect(a.election.currentRole).toBe("leader");
		expect(b.election.currentRole).toBe("follower");
	});

	it("两个次标签先后接管：后点者最终胜出，始终单主", () => {
		const bus = new FakeBus();
		const a = makeTab(bus, "tab-a");
		a.election.start();
		settleElection();
		const b = makeTab(bus, "tab-b");
		b.election.start();
		const c = makeTab(bus, "tab-c");
		c.election.start();

		b.election.takeover();
		expect(b.election.currentRole).toBe("leader");
		c.election.takeover();
		expect(c.election.currentRole).toBe("leader");
		expect(a.election.currentRole).toBe("follower");
		expect(b.election.currentRole).toBe("follower");
		expect(leaderCount([a, b, c])).toBe(1);
	});

	it("主标签关闭（bye）后次标签自动晋升，多次标签只晋升一个", () => {
		const bus = new FakeBus();
		const a = makeTab(bus, "tab-a");
		a.election.start();
		settleElection();
		const b = makeTab(bus, "tab-b");
		b.election.start();
		const c = makeTab(bus, "tab-c");
		c.election.start();

		a.election.stop("bye");
		settleElection();
		expect(leaderCount([b, c])).toBe(1);
		// b/c 同时探活 claim，tabId 小者胜。
		expect(b.election.currentRole).toBe("leader");
		expect(c.election.currentRole).toBe("follower");
		expect(c.election.currentLeaderId).toBe("tab-b");
	});

	it("主标签崩溃无 bye：心跳超时探活无应答后晋升", () => {
		const bus = new FakeBus();
		const a = makeTab(bus, "tab-a");
		a.election.start();
		settleElection();
		const b = makeTab(bus, "tab-b");
		b.election.start();
		expect(b.election.currentRole).toBe("follower");

		// 模拟崩溃：频道静默，心跳停发，也不发 bye。
		a.channel.muted = true;
		vi.advanceTimersByTime(3_000);
		expect(b.election.currentRole).toBe("follower");
		// 心跳超时 3.5s 后探活 250 + claim 250。
		vi.advanceTimersByTime(1_500);
		expect(b.election.currentRole).toBe("leader");
	});

	it("主标签心跳被节流但能应答探活时，次标签不误晋升", () => {
		const bus = new FakeBus();
		const a = makeTab(bus, "tab-a");
		a.election.start();
		settleElection();
		const b = makeTab(bus, "tab-b");
		b.election.start();

		// 模拟后台节流：心跳停发（静默出站心跳靠 mute 太粗，改停其定时器
		// 不可行；用 mute 后在探活窗口内恢复，验证探活应答能挽回）。
		a.channel.muted = true;
		vi.advanceTimersByTime(3_600); // 次标签超时并发出探活（被静默吞掉）
		a.channel.muted = false;
		// 探活已发过无应答将 claim；主标签收到 claim 回 announce 先到先得。
		vi.advanceTimersByTime(600);
		expect(a.election.currentRole).toBe("leader");
		expect(b.election.currentRole).toBe("follower");
		expect(leaderCount([a, b])).toBe(1);
	});

	it("接管时主标签无应答：超时后自行探活晋升", () => {
		const bus = new FakeBus();
		const a = makeTab(bus, "tab-a");
		a.election.start();
		settleElection();
		const b = makeTab(bus, "tab-b");
		b.election.start();

		a.channel.muted = true; // 主标签冻结，takeover 无人处理
		b.election.takeover();
		expect(b.election.currentRole).toBe("follower");
		// takeover 超时 1.5s + 探活 250 + claim 250。
		vi.advanceTimersByTime(2_500);
		expect(b.election.currentRole).toBe("leader");
	});

	it("suspend 让位、resume 重新参选（bfcache）", () => {
		const bus = new FakeBus();
		const a = makeTab(bus, "tab-a");
		a.election.start();
		settleElection();
		const b = makeTab(bus, "tab-b");
		b.election.start();

		a.election.suspend();
		expect(a.election.currentRole).toBe("electing");
		settleElection();
		expect(b.election.currentRole).toBe("leader");

		a.election.resume();
		expect(a.election.currentRole).toBe("follower");
		expect(a.election.currentLeaderId).toBe("tab-b");
		expect(leaderCount([a, b])).toBe(1);
	});

	it("unpaired 广播通知其他标签同步解除", () => {
		const bus = new FakeBus();
		const a = makeTab(bus, "tab-a");
		a.election.start();
		settleElection();
		const b = makeTab(bus, "tab-b");
		b.election.start();

		a.election.stop("unpaired");
		expect(b.unpaired).toBe(1);
		expect(a.unpaired).toBe(0);
	});

	it("双主兜底：确立更早的主标签胜，晚者让位", () => {
		const bus = new FakeBus();
		const a = makeTab(bus, "tab-a");
		a.election.start();
		settleElection();
		expect(a.election.currentRole).toBe("leader");
		const rogue = bus.channel();
		// 对方确立更晚：我胜，仍是主标签。
		rogue.postMessage({ v: 1, type: "announce", from: "tab-x", leaderSince: Date.now() + 60_000 });
		expect(a.election.currentRole).toBe("leader");
		// 对方确立更早（窗口错位双主残局）：我让位。
		rogue.postMessage({ v: 1, type: "heartbeat", from: "tab-x", leaderSince: Date.now() - 60_000 });
		expect(a.election.currentRole).toBe("follower");
		expect(a.election.currentLeaderId).toBe("tab-x");
	});

	it("忽略畸形消息与自发消息", () => {
		const bus = new FakeBus();
		const a = makeTab(bus, "tab-a");
		a.election.start();
		settleElection();
		const rogue = bus.channel();
		rogue.postMessage("garbage");
		rogue.postMessage({ v: 2, type: "takeover", from: "tab-x" });
		rogue.postMessage({ v: 1, type: "takeover", from: "tab-a" });
		rogue.postMessage({ v: 1, type: "bye", from: "tab-x" });
		expect(a.election.currentRole).toBe("leader");
	});
});
