import { describe, expect, it } from "vitest";
import { applyTestResults, diffSyncModels, runWithConcurrency } from "./model-batch";

describe("diffSyncModels", () => {
	it("新增加入、下线移除、保留本地停用选择", () => {
		const local = [{ id: "a" }, { id: "b", disabled: true }, { id: "gone" }];
		const fetched = [{ id: "a", name: "A" }, { id: "b" }, { id: "c" }];
		const diff = diffSyncModels(local, fetched);
		expect(diff.addedIds).toEqual(["c"]);
		expect(diff.removedIds).toEqual(["gone"]);
		expect(diff.keptDisabledIds).toEqual(["b"]);
		expect(diff.merged).toEqual([{ id: "a", name: "A" }, { id: "b", disabled: true }, { id: "c" }]);
	});

	it("上游带 disabled 时以本地选择为准", () => {
		const diff = diffSyncModels([{ id: "a" }], [{ id: "a", disabled: true }]);
		expect(diff.merged).toEqual([{ id: "a" }]);
	});
});

describe("applyTestResults", () => {
	it("通过启用、不通过禁用、未测保持原样", () => {
		const models = [{ id: "a", disabled: true }, { id: "b" }, { id: "c", disabled: true }];
		const next = applyTestResults(
			models,
			new Map([
				["a", true],
				["b", false],
			]),
		);
		expect(next).toEqual([{ id: "a" }, { id: "b", disabled: true }, { id: "c", disabled: true }]);
	});
});

describe("runWithConcurrency", () => {
	it("并发不超过上限且全部执行", async () => {
		let active = 0;
		let peak = 0;
		const done: number[] = [];
		await runWithConcurrency([1, 2, 3, 4, 5, 6, 7], 3, async (item) => {
			active++;
			peak = Math.max(peak, active);
			await new Promise((resolve) => setTimeout(resolve, 5));
			active--;
			done.push(item);
		});
		expect(peak).toBeLessThanOrEqual(3);
		expect(done.sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);
	});

	it("取消后不再调度新任务", async () => {
		let cancelled = false;
		const done: number[] = [];
		await runWithConcurrency(
			[1, 2, 3, 4, 5],
			1,
			async (item) => {
				done.push(item);
				if (item === 2) cancelled = true;
			},
			() => cancelled,
		);
		expect(done).toEqual([1, 2]);
	});
});
