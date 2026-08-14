import { Hono, type Context, type Next } from "hono";
import { getCookie } from "hono/cookie";
import { basename } from "node:path";
import { COOKIE_NAME, verifySession } from "../auth";
import { config } from "../config";
import { repo, type PostStatus } from "../db";
import { parsePostFile, renderMarkdown, slugify } from "../markdown";
import { syncer } from "../syncer";

export const api = new Hono();

// 公开只读索引：终端 cat 命令补全用（只暴露已发布文章的元数据）
api.get("/posts.json", (c) => {
  const posts = repo.allPosts({ status: "published" }).map((p) => ({
    slug: p.slug,
    title: p.title,
    date: p.published_at,
    tags: JSON.parse(p.tags) as string[],
  }));
  return c.json(posts);
});

/**
 * 发布内容上传端点（本地 Obsidian 同步用，token 认证）
 * - 上传：{ md: "<完整 .md 含 frontmatter>", filename: "xxx.md" } → 解析并写入/更新
 * - 删除：{ action: "delete", slug: "xxx" } → 移除对应上传来源文章
 */
api.post("/upload", async (c) => {
  const auth = c.req.header("x-upload-token");
  if (!config.uploadToken || auth !== config.uploadToken) {
    return c.json({ error: "token 无效" }, 401);
  }
  const body = (await c.req.json().catch(() => null)) as
    | { md?: string; filename?: string; action?: string; slug?: string }
    | null;
  if (!body) return c.json({ error: "无效请求体" }, 400);

  if (body.action === "delete") {
    const slug = String(body.slug ?? "").trim();
    const post = repo.getBySlug(slug);
    if (post && post.source === "upload") repo.remove(post.id);
    return c.json({ ok: true });
  }

  const md = String(body.md ?? "").trim();
  if (!md) return c.json({ error: "md 为空" }, 400);
  const parsed = parsePostFile(md);
  const name = basename(String(body.filename ?? `post-${Date.now()}`)).replace(/\.md$/i, "");
  const slug = name.trim() || `post-${Date.now().toString(36)}`;
  const title = parsed.title || slug;
  const publishedAt = parsed.date ?? new Date().toISOString().slice(0, 10);

  const existing = repo.getBySlug(slug);
  if (existing && existing.source !== "upload") {
    return c.json({ error: `slug「${slug}」已被其他来源的文章占用` }, 409);
  }
  const post = existing
    ? repo.update(existing.id, {
        title,
        summary: parsed.summary,
        tags: parsed.tags,
        status: parsed.status,
        contentMd: parsed.content,
        contentHtml: renderMarkdown(parsed.content),
        publishedAt: parsed.date ?? existing.published_at,
      })
    : repo.create({
        slug,
        title,
        summary: parsed.summary,
        tags: parsed.tags,
        status: parsed.status,
        source: "upload",
        contentMd: parsed.content,
        contentHtml: renderMarkdown(parsed.content),
        publishedAt,
      });
  return c.json({ ok: true, slug: post?.slug, status: post?.status });
});

async function requireAdmin(c: Context, next: Next) {
  const token = getCookie(c, COOKIE_NAME);
  if (!verifySession(token)) return c.json({ error: "未登录" }, 401);
  return next();
}

api.use("*", requireAdmin);

interface PostBody {
  title?: string;
  slug?: string;
  summary?: string;
  tags?: string | string[];
  status?: string;
  content?: string;
}

function normalizeBody(body: PostBody) {
  const tags = Array.isArray(body.tags)
    ? body.tags
    : typeof body.tags === "string"
      ? body.tags.split(/[,，、\s]+/).filter(Boolean)
      : [];
  return {
    title: String(body.title ?? "").trim(),
    slug: String(body.slug ?? "").trim(),
    summary: String(body.summary ?? "").trim(),
    tags: [...new Set(tags.map(String).map((s) => s.trim()).filter(Boolean))],
    status: (body.status === "draft" ? "draft" : "published") as PostStatus,
    content: String(body.content ?? ""),
  };
}

function toJson(post: NonNullable<ReturnType<typeof repo.getById>>) {
  return {
    id: post.id,
    slug: post.slug,
    title: post.title,
    summary: post.summary,
    tags: JSON.parse(post.tags) as string[],
    status: post.status,
    source: post.source,
    published_at: post.published_at,
    updated_at: post.updated_at,
  };
}

api.get("/posts", (c) => {
  return c.json(repo.allPosts().map(toJson));
});

api.post("/posts", async (c) => {
  const b = normalizeBody(await c.req.json());
  if (!b.title) return c.json({ error: "标题不能为空" }, 400);
  const post = repo.create({
    slug: b.slug || slugify(b.title) || `post-${Date.now().toString(36)}`,
    title: b.title,
    summary: b.summary,
    tags: b.tags,
    status: b.status,
    source: "admin",
    contentMd: b.content,
    contentHtml: renderMarkdown(b.content),
  });
  return c.json(toJson(post), 201);
});

api.put("/posts/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const existing = repo.getById(id);
  if (!existing) return c.json({ error: "文章不存在" }, 404);
  const b = normalizeBody(await c.req.json());
  if (!b.title) return c.json({ error: "标题不能为空" }, 400);
  const post = repo.update(id, {
    slug: b.slug || slugify(b.title) || existing.slug,
    title: b.title,
    summary: b.summary,
    tags: b.tags,
    status: b.status,
    contentMd: b.content,
    contentHtml: renderMarkdown(b.content),
  });
  return c.json(toJson(post!));
});

api.post("/posts/:id/publish", async (c) => {
  const id = Number(c.req.param("id"));
  const body = (await c.req.json().catch(() => ({}))) as { status?: string };
  const status: PostStatus =
    body.status === "published" ? "published" : "draft";
  const post = repo.setStatus(id, status);
  if (!post) return c.json({ error: "文章不存在" }, 404);
  return c.json(toJson(post));
});

api.delete("/posts/:id", (c) => {
  const id = Number(c.req.param("id"));
  if (!repo.remove(id)) return c.json({ error: "文章不存在" }, 404);
  return c.json({ ok: true });
});

api.post("/sync", async (c) => {
  const result = syncer.scanAll();
  return c.json({ ok: true, ...result });
});
