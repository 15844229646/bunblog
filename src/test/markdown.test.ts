import { describe, expect, test } from "bun:test";
import { normalizeTags, parsePostFile, renderMarkdown, slugify } from "../markdown";

describe("parsePostFile 解析 Obsidian 文章", () => {
  test("完整 frontmatter（中文标题 + 标签数组）", () => {
    const raw = `---
title: 我的第一篇文章
summary: 这是摘要
tags: [bun, 后端, "sqlite"]
status: published
date: 2026-08-01
---
# 正文开始

内容内容`;
    const p = parsePostFile(raw);
    expect(p.title).toBe("我的第一篇文章");
    expect(p.summary).toBe("这是摘要");
    expect(p.tags).toEqual(["bun", "后端", "sqlite"]);
    expect(p.status).toBe("published");
    expect(p.date).toBe("2026-08-01");
    expect(p.content).toContain("# 正文开始");
  });

  test("无 frontmatter：标题回退为空、状态默认 published", () => {
    const p = parsePostFile("只有正文，没有头部");
    expect(p.title).toBe("");
    expect(p.status).toBe("published");
    expect(p.tags).toEqual([]);
    expect(p.content).toBe("只有正文，没有头部");
  });

  test("status: draft 生效", () => {
    const p = parsePostFile("---\nstatus: draft\n---\n内容");
    expect(p.status).toBe("draft");
  });

  test("标签为逗号/顿号/空格分隔的字符串", () => {
    expect(normalizeTags("bun, 后端、数据库 sqlite")).toEqual(["bun", "后端", "数据库", "sqlite"]);
    expect(normalizeTags(["a", " b ", ""])).toEqual(["a", "b"]);
    expect(normalizeTags(undefined)).toEqual([]);
  });
});

describe("renderMarkdown 渲染", () => {
  test("基础 markdown 渲染", () => {
    const html = renderMarkdown("# 标题\n\n段落 **加粗**");
    expect(html).toContain("<h1>标题</h1>");
    expect(html).toContain("<strong>加粗</strong>");
  });

  test("代码块带语言 → 高亮输出 hljs 类名", () => {
    const html = renderMarkdown("```ts\nconst a: number = 1;\n```");
    expect(html).toContain('class="hljs language-ts"');
    expect(html).toContain('class="hljs-keyword"');
  });

  test("未知语言代码块回退 plaintext", () => {
    const html = renderMarkdown("```nolang\nfoo\n```");
    expect(html).toContain("hljs");
  });

  test("vue 代码块映射到 xml 高亮（不落单色）", () => {
    const html = renderMarkdown("```vue\n<template>\n  <p>{{ msg }}</p>\n</template>\n```");
    expect(html).toContain('class="hljs language-vue"');
    // xml 高亮会产生 token span（标签/属性上色）
    expect(html).toContain('class="hljs-');
    expect(html).toContain("<span");
  });

  test("正文裸 HTML 标签被转义（防 <script> 注入吞内容）", () => {
    const html = renderMarkdown("# <script setup> 标题");
    expect(html).not.toContain("<script");
    expect(html).toContain("&lt;script");
  });

  test("行内代码中的标签同样安全", () => {
    const html = renderMarkdown("使用 `<script setup>` 写法");
    expect(html).not.toContain("<script");
    expect(html).toContain("&lt;script setup&gt;");
  });
});

describe("slugify", () => {
  test("中文 slug 保留", () => {
    expect(slugify("我的第一篇文章")).toBe("我的第一篇文章");
  });
  test("英文与符号", () => {
    expect(slugify("Hello World! - Test")).toBe("hello-world-test");
  });
});
