import { describe, expect, it } from "vitest";
import {
	addShot,
	buildFfmpegScript,
	buildPromptsMarkdown,
	buildShotVideoPrompt,
	buildSrt,
	createProject,
	loadStudioProjects,
	moveShot,
	normalizeDurationSec,
	parseStudioProjects,
	removeShot,
	type StudioProject,
	type StudioStorage,
	saveStudioProjects,
	totalDurationSec,
	updateShot,
} from "./studio-model";

function projectWithShots(): StudioProject {
	let project = createProject("雾桥", 1000);
	project = updateShot(project, project.shots[0].id, {
		scene: "S1",
		prompt: "雨夜桥头，女主撑伞回头",
		dialogue: "你终于来了。",
		durationSec: 15,
	});
	project = addShot(project);
	project = updateShot(project, project.shots[1].id, {
		prompt: "空镜：江面雾起",
		dialogue: "",
		durationSec: 5,
	});
	project = addShot(project);
	project = updateShot(project, project.shots[2].id, {
		scene: "S3",
		prompt: "男主递出旧车票",
		dialogue: "这张票，我留了十年。",
		durationSec: 10,
	});
	return project;
}

describe("studio-model shots", () => {
	it("新建项目带一镜默认 15s，加镜/改镜/删镜/排序都生效且不改原对象", () => {
		const project = projectWithShots();
		expect(project.shots).toHaveLength(3);
		expect(totalDurationSec(project)).toBe(30);

		const moved = moveShot(project, project.shots[2].id, -1);
		expect(moved.shots.map((shot) => shot.scene)).toEqual(["S1", "S3", "S2"]);
		expect(project.shots.map((shot) => shot.scene)).toEqual(["S1", "S2", "S3"]);
		// 越界移动原样返回
		expect(moveShot(project, project.shots[0].id, -1)).toBe(project);

		const removed = removeShot(project, project.shots[1].id);
		expect(removed.shots).toHaveLength(2);
		expect(totalDurationSec(removed)).toBe(25);
	});

	it("时长归一：非法回退 15，夹在 1–120", () => {
		expect(normalizeDurationSec(Number.NaN)).toBe(15);
		expect(normalizeDurationSec(0)).toBe(1);
		expect(normalizeDurationSec(999)).toBe(120);
		expect(normalizeDurationSec(7.26)).toBe(7.3);
	});
});

describe("buildSrt", () => {
	it("按时长累计时间轴，无台词镜只推进时间不占序号", () => {
		expect(buildSrt(projectWithShots())).toBe(
			[
				"1",
				"00:00:00,000 --> 00:00:15,000",
				"你终于来了。",
				"",
				"2",
				"00:00:20,000 --> 00:00:30,000",
				"这张票，我留了十年。",
				"",
			].join("\n"),
		);
	});

	it("全无台词时为空串；超过一小时正确进位", () => {
		let project = createProject("长片");
		project = updateShot(project, project.shots[0].id, { durationSec: 120, dialogue: "" });
		expect(buildSrt(project)).toBe("");
		for (let i = 0; i < 30; i += 1) {
			project = addShot(project);
			project = updateShot(project, project.shots[project.shots.length - 1].id, {
				durationSec: 120,
				dialogue: i === 29 ? "最后一句" : "",
			});
		}
		expect(buildSrt(project)).toContain("01:00:00,000 --> 01:02:00,000");
	});
});

describe("exports", () => {
	const labels = {
		promptsTitle: "逐镜提示词",
		duration: "时长",
		prompt: "画面提示词",
		dialogue: "台词",
		clip: "片段文件",
	};

	it("逐镜提示词 Markdown 含场号/时长/片段/提示词/台词", () => {
		const md = buildPromptsMarkdown(projectWithShots(), labels);
		expect(md).toContain("# 雾桥");
		expect(md).toContain("## S1");
		expect(md).toContain("- 时长: 15s");
		expect(md).toContain("`clips/s2.mp4`");
		expect(md).toContain("雨夜桥头，女主撑伞回头");
		expect(md).toContain("这张票，我留了十年。");
	});

	it("build.sh 按分镜顺序 concat 并烧录字幕", () => {
		const script = buildFfmpegScript(projectWithShots());
		expect(script).toContain("file 'clips/s1.mp4'\nfile 'clips/s2.mp4'\nfile 'clips/s3.mp4'");
		expect(script).toContain("ffmpeg -y -f concat -safe 0 -i concat-list.txt -c copy merged.mp4");
		expect(script).toContain("subtitles=subtitles.srt");
	});

	it("单镜生成草稿带提示词、台词与片段落点", () => {
		const project = projectWithShots();
		const draft = buildShotVideoPrompt(project, project.shots[0], 0, {
			instruction: "用 generate_video 生成",
			scene: "场号",
			duration: "时长",
			dialogue: "台词",
			modelHint: "保存为 {{clip}}",
		});
		expect(draft).toContain("用 generate_video 生成");
		expect(draft).toContain("场号: S1 (雾桥)");
		expect(draft).toContain("雨夜桥头，女主撑伞回头");
		expect(draft).toContain("台词: 你终于来了。");
		expect(draft).toContain("保存为 clips/s1.mp4");
	});
});

describe("storage", () => {
	it("存取往返一致，损坏数据宽松丢弃不抛错", () => {
		const data = new Map<string, string>();
		const storage: StudioStorage = {
			getItem: (key) => data.get(key) ?? null,
			setItem: (key, value) => data.set(key, value),
		};
		const project = projectWithShots();
		saveStudioProjects(storage, [project]);
		expect(loadStudioProjects(storage)).toEqual([project]);

		expect(parseStudioProjects("nope")).toEqual([]);
		expect(parseStudioProjects([{ id: 1 }, null, { id: "p", shots: [{ bad: true }] }])).toEqual([
			{ id: "p", title: "", script: "", shots: [], createdAt: 0, updatedAt: 0 },
		]);
		data.set("centfox-content-studio-v1", "{broken json");
		expect(loadStudioProjects(storage)).toEqual([]);
	});
});
