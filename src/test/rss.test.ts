import { describe, expect, test } from "bun:test";
import { createDb } from "../db";
import { buildRss } from "../views";

describe("RSS 生成", () => {
  test("包含文章标题、链接与内容", () => {
    const db = createDb(":memory:");
    db.create({
      slug: "hello",
      title: "你好，博客",
      summary: "简介",
      tags: ["bun"],
      status: "published",
      source: "admin",
      contentMd: "# 内容",
      contentHtml: "<h1>内容</h1>",
      publishedAt: "2026-08-01",
    });
    const posts = db.allPosts({ status: "published" });
    const xml = buildRss(posts, "http://localhost:3000");
    expect(xml).toContain("<rss version=\"2.0\"");
    expect(xml).toContain("<title><![CDATA[你好，博客]]></title>");
    expect(xml).toContain("http://localhost:3000/post/hello");
    expect(xml).toContain("<pubDate>");
    expect(xml).toContain("<![CDATA[<h1>内容</h1>]]>");
    db.close();
  });
});
