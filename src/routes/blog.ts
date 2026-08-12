import { Hono, type Context } from "hono";
import { repo } from "../db";
import {
  esc,
  fmtDate,
  getTheme,
  page,
  parseTags,
  pagination,
  postCard,
  tagClass,
  termEcho,
} from "../views";

const PER_PAGE = 10;

/** 终端主题才显示命令回声；其他主题由窗口标题承载路由信息 */
function echo(c: Context, cmd: string): string {
  return getTheme(c) === "terminal" ? termEcho(cmd) : "";
}

export const blog = new Hono();

blog.get("/", (c) => {
  const theme = getTheme(c);
  const pageNo = Math.max(1, Number(c.req.query("page") ?? 1) || 1);
  const total = repo.count({ status: "published" });
  const totalPages = Math.max(1, Math.ceil(total / PER_PAGE));
  const rows = repo.allPosts({
    status: "published",
    limit: PER_PAGE,
    offset: (pageNo - 1) * PER_PAGE,
  });
  const body =
    echo(c, "ls") +
    (theme === "terminal"
      ? `<p class="term-total">total ${total} 篇 · 第 ${pageNo}/${totalPages} 页</p>`
      : `<p class="rpost-total">共 ${total} 篇文章 · 第 ${pageNo}/${totalPages} 页</p>`) +
    (rows.length
      ? rows.map((p) => postCard(p, theme)).join("\n") + pagination(pageNo, totalPages, "/")
      : `<p class="empty-hint">还没有文章。到 <a href="/admin">后台</a> 写第一篇，或放进 Obsidian 的「发布」文件夹。</p>`);
  return c.html(page("ls · 文章列表", body, theme));
});

blog.get("/post/:slug", (c) => {
  const theme = getTheme(c);
  const slug = c.req.param("slug");
  const post = repo.getBySlug(slug);
  if (!post || post.status !== "published") {
    const body =
      echo(c, `cat ${slug}.md`) +
      `<p class="term-error-text">cat: ${esc(slug)}.md: No such file or directory</p>` +
      `<p class="term-hint">输入 <b>ls</b> 查看全部文章，或 <b>grep &lt;关键词&gt;</b> 搜索。</p>`;
    return c.html(page(`cat ${slug}.md · 404`, body, theme), 404);
  }
  const tags = parseTags(post.tags)
    .map((t) => `<a class="tag ${tagClass(t)}" href="/tag/${encodeURIComponent(t)}">#${esc(t)}</a>`)
    .join(" ");
  const body =
    echo(c, `cat ${post.slug}.md`) +
    `<article class="post-detail">
  <h1 class="post-title">${esc(post.title)}</h1>
  <div class="post-meta">
    <time datetime="${esc(fmtDate(post.published_at))}">${esc(fmtDate(post.published_at))}</time>
    ${tags ? `<span>${tags}</span>` : ""}
  </div>
  ${post.summary ? `<p class="post-summary">${esc(post.summary)}</p>` : ""}
  <div class="markdown-body">${post.content_html}</div>
</article>`;
  return c.html(page(`cat ${post.slug}.md`, body, theme));
});

blog.get("/tags", (c) => {
  const theme = getTheme(c);
  const tags = repo.tagCounts();
  const body =
    echo(c, "tags --sort=count") +
    (tags.length
      ? `<div class="tag-cloud">${tags
          .map(
            (t) =>
              `<a class="tag ${tagClass(t.tag)}" href="/tag/${encodeURIComponent(t.tag)}">#${esc(t.tag)} <span class="tag-count">${t.count}</span></a>`
          )
          .join("")}</div>`
      : `<p class="empty-hint">暂无标签。</p>`);
  return c.html(page("tags · 标签", body, theme));
});

blog.get("/tag/:tag", (c) => {
  const theme = getTheme(c);
  const tag = c.req.param("tag");
  const rows = repo.allPosts({ status: "published", tag });
  const body =
    echo(c, `ls --tag=${tag}`) +
    (rows.length
      ? rows.map((p) => postCard(p, theme)).join("\n")
      : `<p class="empty-hint">该标签下暂无文章。</p>`);
  return c.html(page(`ls --tag=${tag}`, body, theme));
});

blog.get("/archive", (c) => {
  const theme = getTheme(c);
  const months = repo.months();
  const body =
    echo(c, "log --oneline --group=month") +
    `<ul class="archive-list">
    ${months
      .map((m) => {
        const rows = repo
          .allPosts({ status: "published", limit: 500 })
          .filter((p) => (p.published_at ?? "").startsWith(m.month));
        const items = rows
          .map(
            (p) =>
              `<li><time>${esc(fmtDate(p.published_at))}</time> <a href="/post/${encodeURIComponent(p.slug)}">${esc(p.title)}</a></li>`
          )
          .join("");
        return `<li class="archive-month"><strong>${esc(m.month)}</strong> <span class="term-count">(${m.count})</span><ul>${items}</ul></li>`;
      })
      .join("")}
  </ul>`;
  return c.html(page("log · 归档", body, theme));
});

blog.get("/search", (c) => {
  const theme = getTheme(c);
  const q = (c.req.query("q") ?? "").trim();
  if (!q) {
    return c.html(
      page(
        "grep · 搜索",
        echo(c, "grep <关键词>") +
          `<p class="term-hint">在搜索框输入关键词，或（终端主题下）在底部输入 <b>grep &lt;关键词&gt;</b>。</p>`,
        theme
      )
    );
  }
  const rows = repo.allPosts({ status: "published", q });
  const body =
    echo(c, `grep -ri "${esc(q)}"`) +
    `<p class="term-total">${rows.length} 个匹配结果</p>` +
    (rows.length
      ? rows.map((p) => postCard(p, theme)).join("\n")
      : `<p class="term-error-text">grep: "${esc(q)}": 没有匹配的文章。</p>`);
  return c.html(page(`grep "${q}"`, body, theme));
});
