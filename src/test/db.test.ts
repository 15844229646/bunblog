import { afterAll, describe, expect, test } from "bun:test";
import { createDb, type Repo } from "../db";

const db: Repo = createDb(":memory:");

afterAll(() => db.close());

function makeInput(over: Partial<Parameters<Repo["create"]>[0]> = {}) {
  return {
    slug: "test-post",
    title: "测试文章",
    summary: "摘要",
    tags: ["bun", "测试"],
    status: "published" as const,
    source: "admin" as const,
    contentMd: "# 内容",
    contentHtml: "<h1>内容</h1>",
    ...over,
  };
}

describe("post CRUD", () => {
  test("创建并查询", () => {
    const p = db.create(makeInput());
    expect(p.id).toBeGreaterThan(0);
    const got = db.getBySlug("test-post");
    expect(got?.title).toBe("测试文章");
    expect(JSON.parse(got!.tags)).toEqual(["bun", "测试"]);
  });

  test("slug 冲突自动追加 -2", () => {
    const p = db.create(makeInput({ slug: "dup" }));
    const p2 = db.create(makeInput({ slug: "dup" }));
    expect(p.slug).toBe("dup");
    expect(p2.slug).toBe("dup-2");
  });

  test("更新与删除", () => {
    const p = db.create(makeInput({ slug: "crud" }));
    db.update(p.id, { title: "改名", contentHtml: "<p>新</p>" });
    expect(db.getById(p.id)?.title).toBe("改名");
    expect(db.remove(p.id)).toBe(true);
    expect(db.getById(p.id)).toBeNull();
  });

  test("setStatus 从草稿转发布补 published_at", () => {
    const p = db.create(makeInput({ slug: "draft-post", status: "draft" }));
    expect(p.published_at).toBeNull();
    const published = db.setStatus(p.id, "published");
    expect(published?.published_at).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("Obsidian 同步", () => {
  const path = "E:\\obsidian-dir\\发布\\2026-08-01-测试.md";

  test("首次同步插入，再次同步按 source_path 更新", () => {
    db.upsertFromObsidian(
      makeInput({
        source: "obsidian",
        sourcePath: path,
        slug: "2026-08-01-测试",
        title: "旧标题",
      })
    );
    db.upsertFromObsidian(
      makeInput({
        source: "obsidian",
        sourcePath: path,
        slug: "2026-08-01-测试",
        title: "新标题",
      })
    );
    const rows = db.allPosts({ status: "published" }).filter((r) => r.source === "obsidian" && r.source_path === path);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.title).toBe("新标题");
  });

  test("removeBySourcePath 删除对应文章", () => {
    expect(db.removeBySourcePath(path)).toBe(true);
    expect(db.findBySourcePath(path)).toBeNull();
  });

  test("pruneObsidian 移除已不在目录中的文章", () => {
    db.upsertFromObsidian(makeInput({ source: "obsidian", sourcePath: "E:\\obsidian-dir\\发布\\存在.md", slug: "存在" }));
    db.upsertFromObsidian(makeInput({ source: "obsidian", sourcePath: "E:\\obsidian-dir\\发布\\已删.md", slug: "已删" }));
    const removed = db.pruneObsidian(new Set(["E:\\obsidian-dir\\发布\\存在.md"]));
    expect(removed).toBe(1);
    expect(db.findBySourcePath("E:\\obsidian-dir\\发布\\已删.md")).toBeNull();
    expect(db.findBySourcePath("E:\\obsidian-dir\\发布\\存在.md")).not.toBeNull();
  });
});

describe("统计", () => {
  test("tagCounts 与 months", () => {
    db.create(makeInput({ slug: "stat-1", tags: ["bun"], publishedAt: "2026-07-01" }));
    db.create(makeInput({ slug: "stat-2", tags: ["bun", "后端"], publishedAt: "2026-08-02" }));
    const counts = db.tagCounts();
    expect(counts.find((t) => t.tag === "bun")?.count).toBeGreaterThanOrEqual(3);
    const months = db.months();
    expect(months.some((m) => m.month === "2026-08")).toBe(true);
  });
});
