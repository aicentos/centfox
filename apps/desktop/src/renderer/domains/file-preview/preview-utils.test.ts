import { describe, expect, it } from "vitest";
import { isPreviewSupported, isTextExtension } from "./preview-utils";

/**
 * 全格式审计清单（2026-12-24）：宿主文本/代码预览这一层必须覆盖的常见
 * 文本类格式。图片/音视频/svg/pdf/office/数据表格/压缩包由预装插件
 * （media-viewer/svg-viewer/office-viewer/data-viewer）覆盖，不在此断言。
 */
describe("isPreviewSupported 审计清单", () => {
	it("文/代码/md/json/html 常见格式", () => {
		for (const name of [
			"a.txt",
			"a.md",
			"a.mdx",
			"a.markdown",
			"a.json",
			"a.jsonc",
			"a.json5",
			"a.jsonl",
			"a.ndjson",
			"a.yaml",
			"a.yml",
			"a.toml",
			"a.xml",
			"a.html",
			"a.htm",
			"a.xhtml",
			"a.css",
			"a.scss",
			"a.ts",
			"a.tsx",
			"a.js",
			"a.jsx",
			"a.py",
			"a.go",
			"a.rs",
			"a.java",
			"a.kt",
			"a.swift",
			"a.rb",
			"a.php",
			"a.c",
			"a.cpp",
			"a.h",
			"a.cs",
			"a.sh",
			"a.sql",
			"a.graphql",
			"a.lua",
			"a.r",
			"a.dart",
			"a.vue",
			"a.svelte",
			"a.diff",
			"a.patch",
			"a.rst",
			"a.tex",
			"a.srt",
			"a.vtt",
			"a.proto",
			"a.prisma",
			"a.tf",
			"a.ps1",
			"a.bat",
			"a.zig",
			"a.sol",
			"a.ex",
			"a.hs",
			"a.scala",
			"a.log",
			"a.env",
			"a.ini",
			"a.cfg",
			"a.conf",
			"a.csv",
			"a.tsv",
		]) {
			expect(isPreviewSupported(name), name).toBe(true);
		}
	});

	it("无扩展名与点文件按全名识别", () => {
		for (const name of [
			"Dockerfile",
			"Makefile",
			"LICENSE",
			"README",
			"Gemfile",
			".gitignore",
			".dockerignore",
			".editorconfig",
			".npmrc",
			".env",
			"/home/user/project/Dockerfile",
			"C:\\proj\\.gitignore",
		]) {
			expect(isPreviewSupported(name), name).toBe(true);
		}
	});

	it("二进制格式不冒充文本支持", () => {
		for (const name of ["a.png", "a.pdf", "a.docx", "a.zip", "a.exe", "a.dwg", "noext"]) {
			expect(isPreviewSupported(name), name).toBe(false);
		}
		expect(isTextExtension("jsonl")).toBe(true);
		expect(isTextExtension("png")).toBe(false);
	});
});
