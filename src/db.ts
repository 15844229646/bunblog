import { Database, type SQLQueryBindings } from "bun:sqlite";

export type PostStatus = "published" | "draft";
export type PostSource = "admin" | "obsidian" | "upload";

export interface PostRow {
  id: number;
  slug: string;
  title: string;
  summary: string;
  content_md: string;
  content_html: string;
  tags: string; // JSON 数组字符串
  status: PostStatus;
  source: PostSource;
  source_path: string | null;
  published_at: string | null;
  updated_at: string;
}

export interface PostInput {
  slug: string;
  title: string;
  summary: string;
  tags: string[];
  status: PostStatus;
  source: PostSource;
  sourcePath?: string | null;
  contentMd: string;
  contentHtml: string;
  publishedAt?: string | null;
}

export interface ListOptions {
  status?: PostStatus;
  tag?: string;
  q?: string;
  limit?: number;
  offset?: number;
}

export interface Repo {
  allPosts(opts?: ListOptions): PostRow[];
  count(opts?: Pick<ListOptions, "status" | "tag" | "q">): number;
  getBySlug(slug: string): PostRow | null;
  getById(id: number): PostRow | null;
  findBySourcePath(sourcePath: string): PostRow | null;
  create(input: PostInput): PostRow;
  update(id: number, input: Partial<PostInput>): PostRow | null;
  remove(id: number): boolean;
  setStatus(id: number, status: PostStatus): PostRow | null;
  upsertFromObsidian(input: PostInput): PostRow;
  removeBySourcePath(sourcePath: string): boolean;
  /** 删除已不在 watch 目录中的 Obsidian 来源文章，返回删除数 */
  pruneObsidian(existingPaths: Set<string>): number;
  tagCounts(): { tag: string; count: number }[];
  months(): { month: string; count: number }[];
  close(): void;
}

export function createDb(path: string): Repo {
  const db = new Database(path, { create: true });
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec(`
    CREATE TABLE IF NOT EXISTS posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      content_md TEXT NOT NULL DEFAULT '',
      content_html TEXT NOT NULL DEFAULT '',
      tags TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'published',
      source TEXT NOT NULL DEFAULT 'admin',
      source_path TEXT,
      published_at TEXT,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_posts_status ON posts(status, published_at DESC);
    CREATE INDEX IF NOT EXISTS idx_posts_slug ON posts(slug);
    CREATE INDEX IF NOT EXISTS idx_posts_source_path ON posts(source_path);
  `);

  const rowToPost = (row: Record<string, unknown> | null): PostRow | null => {
    if (!row) return null;
    return row as unknown as PostRow;
  };

  /** slug 冲突时追加 -2/-3 保证唯一 */
  function uniqueSlug(slug: string, excludeId?: number): string {
    if (!slug) slug = `post-${Date.now().toString(36)}`;
    const q = db.query(
      "SELECT id FROM posts WHERE slug = ? AND id != ?"
    );
    let candidate = slug;
    let n = 2;
    while (q.get(candidate, excludeId ?? -1)) {
      candidate = `${slug}-${n++}`;
    }
    return candidate;
  }

  function list(opts: ListOptions = {}): PostRow[] {
    const conds: string[] = [];
    const params: SQLQueryBindings[] = [];
    if (opts.status) {
      conds.push("status = ?");
      params.push(opts.status);
    }
    if (opts.q) {
      conds.push("(title LIKE ? OR summary LIKE ? OR content_md LIKE ?)");
      const like = `%${opts.q}%`;
      params.push(like, like, like);
    }
    if (opts.tag) {
      conds.push("tags LIKE ?");
      params.push(`%"${opts.tag}"%`);
    }
    const where = conds.length ? `WHERE ${conds.join(" AND ")}` : "";
    const limit = opts.limit ?? 100;
    const offset = opts.offset ?? 0;
    const q = db.query(
      `SELECT * FROM posts ${where} ORDER BY published_at DESC, id DESC LIMIT ? OFFSET ?`
    );
    return (q.all(...params, limit, offset) as Record<string, unknown>[]).map(
      (r) => rowToPost(r)!
    );
  }

  return {
    allPosts: list,
    count(opts: ListOptions = {}) {
      const conds: string[] = [];
      const params: SQLQueryBindings[] = [];
      if (opts.status) {
        conds.push("status = ?");
        params.push(opts.status);
      }
      if (opts.q) {
        conds.push("(title LIKE ? OR content_md LIKE ?)");
        const like = `%${opts.q}%`;
        params.push(like, like);
      }
      if (opts.tag) {
        conds.push("tags LIKE ?");
        params.push(`%"${opts.tag}"%`);
      }
      const where = conds.length ? `WHERE ${conds.join(" AND ")}` : "";
      const q = db.query(`SELECT COUNT(*) AS n FROM posts ${where}`);
      return Number((q.get(...params) as Record<string, unknown>).n ?? 0);
    },

    getBySlug(slug) {
      return rowToPost(
        db.query("SELECT * FROM posts WHERE slug = ?").get(slug) as
          | Record<string, unknown>
          | null
      );
    },

    getById(id) {
      return rowToPost(
        db.query("SELECT * FROM posts WHERE id = ?").get(id) as
          | Record<string, unknown>
          | null
      );
    },

    findBySourcePath(sourcePath) {
      return rowToPost(
        db.query("SELECT * FROM posts WHERE source_path = ?").get(sourcePath) as
          | Record<string, unknown>
          | null
      );
    },

    create(input) {
      const slug = uniqueSlug(input.slug);
      const now = new Date().toISOString();
      const publishedAt =
        input.status === "published"
          ? input.publishedAt ?? now.slice(0, 10)
          : null;
      const r = db
        .query(
          `INSERT INTO posts (slug, title, summary, content_md, content_html, tags, status, source, source_path, published_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          slug,
          input.title,
          input.summary,
          input.contentMd,
          input.contentHtml,
          JSON.stringify(input.tags),
          input.status,
          input.source,
          input.sourcePath ?? null,
          publishedAt,
          now
        );
      return this.getById(Number(r.lastInsertRowid))!;
    },

    update(id, input) {
      const existing = this.getById(id);
      if (!existing) return null;
      const now = new Date().toISOString();
      const next = {
        slug: input.slug ?? existing.slug,
        title: input.title ?? existing.title,
        summary: input.summary ?? existing.summary,
        tags: JSON.stringify(input.tags ?? JSON.parse(existing.tags)),
        contentMd: input.contentMd ?? existing.content_md,
        contentHtml: input.contentHtml ?? existing.content_html,
        status: input.status ?? existing.status,
        source: input.source ?? existing.source,
        sourcePath:
          input.sourcePath !== undefined
            ? input.sourcePath
            : existing.source_path,
        publishedAt:
          input.publishedAt !== undefined
            ? input.publishedAt
            : existing.published_at,
      };
      // 从草稿发布时补 published_at
      if (next.status === "published" && !next.publishedAt) {
        next.publishedAt = now.slice(0, 10);
      }
      const slug = uniqueSlug(next.slug, id);
      db.query(
        `UPDATE posts SET slug=?, title=?, summary=?, content_md=?, content_html=?, tags=?, status=?, source=?, source_path=?, published_at=?, updated_at=? WHERE id=?`
      ).run(
        slug,
        next.title,
        next.summary,
        next.contentMd,
        next.contentHtml,
        next.tags,
        next.status,
        next.source,
        next.sourcePath,
        next.publishedAt,
        now,
        id
      );
      return this.getById(id);
    },

    remove(id) {
      return (
        db.query("DELETE FROM posts WHERE id = ?").run(id).changes > 0
      );
    },

    setStatus(id, status) {
      const existing = this.getById(id);
      if (!existing) return null;
      return this.update(id, {
        status,
        publishedAt:
          status === "published" && !existing.published_at
            ? new Date().toISOString().slice(0, 10)
            : existing.published_at,
      });
    },

    upsertFromObsidian(input) {
      const existing = this.findBySourcePath(input.sourcePath ?? "");
      if (existing) {
        return (
          this.update(existing.id, {
            ...input,
            sourcePath: input.sourcePath ?? null,
            // 保留原发布时间，除非文章明确给了 date
            publishedAt: input.publishedAt ?? existing.published_at,
          }) ?? existing
        );
      }
      return this.create(input);
    },

    removeBySourcePath(sourcePath) {
      return (
        db.query("DELETE FROM posts WHERE source_path = ?").run(sourcePath)
          .changes > 0
      );
    },

    pruneObsidian(existingPaths) {
      const rows = db
        .query(
          "SELECT id, source_path FROM posts WHERE source = 'obsidian' AND source_path IS NOT NULL"
        )
        .all() as Record<string, unknown>[];
      let removed = 0;
      for (const r of rows) {
        if (!existingPaths.has(String(r.source_path))) {
          db.query("DELETE FROM posts WHERE id = ?").run(Number(r.id));
          removed++;
        }
      }
      return removed;
    },

    tagCounts() {
      const rows = db
        .query(
          "SELECT tags FROM posts WHERE status = 'published'"
        )
        .all() as Record<string, unknown>[];
      const counts = new Map<string, number>();
      for (const r of rows) {
        const tags = JSON.parse(String(r.tags ?? "[]")) as string[];
        for (const t of tags) {
          counts.set(t, (counts.get(t) ?? 0) + 1);
        }
      }
      return [...counts.entries()]
        .map(([tag, count]) => ({ tag, count }))
        .sort((a, b) => b.count - a.count);
    },

    months() {
      const rows = db
        .query(
          "SELECT substr(published_at, 1, 7) AS m, COUNT(*) AS n FROM posts WHERE status = 'published' AND published_at IS NOT NULL GROUP BY m ORDER BY m DESC"
        )
        .all() as Record<string, unknown>[];
      return rows.map((r) => ({
        month: String(r.m),
        count: Number(r.n),
      }));
    },

    close() {
      db.close();
    },
  };
}

// 应用级单例（进程内共享）
export const repo = createDb(
  Bun.env.DB_PATH ?? import.meta.dir + "/../blog.db"
);
