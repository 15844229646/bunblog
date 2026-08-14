import type { Context } from "hono";
import { getCookie } from "hono/cookie";
import { config } from "./config";
import type { PostRow } from "./db";

/** 前台风格主题（cookie "skin" 持久化，服务端渲染） */
export type Theme = "terminal" | "retro";
export const THEMES: Theme[] = ["terminal", "retro"];

export function getTheme(c: Context): Theme {
  return getCookie(c, "skin") === "retro" ? "retro" : "terminal";
}

/** HTML 转义 */
export function esc(s: unknown): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function fmtDate(iso: string | null | undefined): string {
  return iso ? iso.slice(0, 10) : "";
}

export function parseTags(json: string): string[] {
  try {
    return JSON.parse(json) as string[];
  } catch {
    return [];
  }
}

/** 按标签名哈希分配到 8 色板，让标签呈现不同颜色 */
export function tagClass(tag: string): string {
  let h = 0;
  for (let i = 0; i < tag.length; i++) h = (h * 31 + tag.charCodeAt(i)) >>> 0;
  return `tag tag-${h % 8}`;
}

function pageHead(title: string): string {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<script>
// 主题防闪烁：渲染前根据 localStorage / 系统偏好设置 data-theme
(function(){try{var t=localStorage.getItem("theme");if(t==="dark"||(!t&&window.matchMedia("(prefers-color-scheme: dark)").matches)){document.documentElement.setAttribute("data-theme","dark");}}catch(e){}})();
</script>
<link rel="stylesheet" href="/static/style.css">
<link rel="stylesheet" href="/static/retro.css">
<link rel="icon" type="image/svg+xml" href="/static/logo.svg">
<link rel="alternate" type="application/rss+xml" title="RSS" href="/feed.xml">
<script defer src="/static/theme.js"></script>
</head>
<body>`;
}

/** 前台导航：命令式风格 */
function siteNav(): string {
  return `<nav class="term-nav">
  <a href="/">ls <b>首页</b></a>
  <a href="/tags">tags <b>标签</b></a>
  <a href="/archive">log <b>归档</b></a>
  <form class="search-form" action="/search" method="get">
    <input type="search" name="q" placeholder="grep 搜索文章…" aria-label="搜索">
  </form>
  <a href="/feed.xml">rss</a>
  <a href="/admin">admin</a>
</nav>`;
}

/** 前台页面：按主题分发 */
export function page(title: string, body: string, theme: Theme = "terminal"): string {
  return theme === "retro" ? pageRetro(title, body) : pageTerminal(title, body);
}

/** 站点 Logo：终端窗口 + 红黄绿点 + 提示符光标（currentColor 跟随主题，光标闪烁） */
function siteLogo(): string {
  return `<svg class="site-logo" viewBox="0 0 36 36" aria-hidden="true">
  <rect x="1.5" y="1.5" width="33" height="33" rx="9" fill="none" stroke="currentColor" stroke-width="1.8" opacity="0.9"/>
  <circle cx="9" cy="9.5" r="2.4" fill="#ff5f57"/>
  <circle cx="15" cy="9.5" r="2.4" fill="#febc2e"/>
  <circle cx="21" cy="9.5" r="2.4" fill="#28c840"/>
  <text x="8.5" y="26.5" font-family="Consolas, 'Courier New', monospace" font-size="14" font-weight="700" fill="currentColor">&gt;</text>
  <rect class="logo-cursor" x="17" y="16.5" width="8.5" height="3" fill="currentColor"/>
</svg>`;
}

/** 前台页面：模拟终端窗口 */
function pageTerminal(title: string, body: string): string {
  return `${pageHead(title)}
<div class="term-window">
  <header class="term-titlebar">
    ${siteLogo()}
    <span class="term-dots" aria-hidden="true"><i class="dot dot-r"></i><i class="dot dot-y"></i><i class="dot dot-g"></i></span>
    <span class="term-title">BLOG_TERMINAL — ${esc(title)}</span>
    <button id="theme-toggle" class="theme-toggle" type="button" aria-label="切换亮暗主题">🌙</button>
  </header>
  ${siteNav()}
  <main class="term-content">${body}</main>
  <div id="term-error" class="term-error" role="status"></div>
  <footer class="term-inputbar">
    <span class="term-prompt">&gt;</span>
    <input id="term-input" type="text" autocomplete="off" spellcheck="false" placeholder="输入 help 查看命令…" aria-label="终端命令">
    <span class="term-cursor" aria-hidden="true">█</span>
  </footer>
</div>
<script src="/static/terminal.js"></script>
</body>
</html>`;
}

/** 前台页面：90s 复古窗口桌面 */
function pageRetro(title: string, body: string): string {
  return `${pageHead(title)}
<div class="retro-desktop">
  <main class="retro-stage">
    <div class="win win-back" aria-hidden="true">
      <div class="win-titlebar"><span class="win-icon">🗁</span><span class="win-title">资源管理器 — C:\\blog</span></div>
    </div>
    <div class="win win-main">
      <div class="win-titlebar">
        ${siteLogo()}
        <span class="win-icon">📄</span>
        <span class="win-title">${esc(title)}</span>
        <span class="win-btns" aria-hidden="true"><i>—</i><i>□</i><i>×</i></span>
      </div>
      <div class="win-menubar">${retroMenu()}</div>
      <div class="win-body">${body}</div>
    </div>
  </main>
  <footer class="retro-taskbar">
    <button class="start-btn" type="button">▣ 开始</button>
    <div class="task-item">${esc(title)}</div>
    <div class="taskbar-right">
      <label class="skin-label">风格
        <select id="skin-select" aria-label="选择风格主题">
          ${THEMES.map((t) => `<option value="${t}" ${t === "retro" ? "selected" : ""}>${t}</option>`).join("")}
        </select>
      </label>
      <button id="theme-toggle" class="theme-toggle" type="button" aria-label="切换亮暗主题">🌙</button>
      <span class="task-clock" aria-label="当前时间">12:00</span>
    </div>
  </footer>
</div>
<script src="/static/theme.js"></script>
</body>
</html>`;
}

/** 复古窗口菜单栏 */
function retroMenu(): string {
  return `<a href="/">文件</a><a href="/tags">查看</a><a href="/archive">帮助</a>
  <form class="search-form" action="/search" method="get">
    <input type="search" name="q" placeholder="搜索文章…" aria-label="搜索">
  </form>
  <a href="/feed.xml">RSS</a>
  <a href="/admin">后台</a>`;
}

/** 命令回声行（页面顶部，模拟终端输出） */
export function termEcho(cmd: string): string {
  return `<p class="term-echo"><span class="term-prompt">&gt;</span> ${esc(cmd)}</p>`;
}

/** 文章行（按主题渲染） */
export function postCard(p: PostRow, theme: Theme = "terminal"): string {
  return theme === "retro" ? retroPostRow(p) : termPostRow(p);
}

/** 终端 ls 风格文章行 */
function termPostRow(p: PostRow): string {
  const tags = parseTags(p.tags)
    .map((t) => `<a class="tag ${tagClass(t)}" href="/tag/${encodeURIComponent(t)}">#${esc(t)}</a>`)
    .join(" ");
  return `<article class="term-post">
  <div class="term-post-head">
    <span class="term-tree" aria-hidden="true">├─</span>
    <span class="term-date">${esc(fmtDate(p.published_at))}</span>
    <a class="term-post-title" href="/post/${encodeURIComponent(p.slug)}">${esc(p.title)}</a>
    ${tags ? `<span class="term-post-tags">${tags}</span>` : ""}
  </div>
  ${p.summary ? `<p class="term-post-summary">${esc(p.summary)}</p>` : ""}
</article>`;
}

/** 复古窗口"资源管理器"风格文章行 */
function retroPostRow(p: PostRow): string {
  const tags = parseTags(p.tags)
    .map((t) => `<a class="tag ${tagClass(t)}" href="/tag/${encodeURIComponent(t)}">#${esc(t)}</a>`)
    .join(" ");
  return `<article class="rpost">
  <span class="rpost-icon" aria-hidden="true">🗎</span>
  <a class="rpost-name" href="/post/${encodeURIComponent(p.slug)}">${esc(p.title)}</a>
  <span class="rpost-date">${esc(fmtDate(p.published_at))}</span>
  <span class="rpost-tags">${tags}</span>
</article>`;
}

export function pagination(current: number, totalPages: number, base: string): string {
  if (totalPages <= 1) return "";
  const links: string[] = [];
  for (let i = 1; i <= totalPages; i++) {
    const sep = base.includes("?") ? "&" : "?";
    links.push(
      i === current
        ? `<span class="page current">${i}</span>`
        : `<a class="page" href="${esc(base)}${sep}page=${i}">${i}</a>`
    );
  }
  return `<nav class="pagination"><span class="pagination-label">page</span>${links.join("")}</nav>`;
}

// ---------------- 后台 ----------------

export function adminPage(title: string, body: string): string {
  return `${pageHead(title)}
<header class="site-header admin-header">
  <div class="container header-inner">
    ${siteLogo()}
    <a class="site-title" href="/admin">博客后台</a>
    <nav class="site-nav">
      <a href="/admin/new">写文章</a>
      <a href="/admin">文章管理</a>
      <button id="btn-sync" class="btn btn-small">从 Obsidian 同步</button>
      <a href="/" target="_blank">查看前台</a>
      <a href="/admin/logout">退出</a>
      <button id="theme-toggle" class="theme-toggle" type="button" aria-label="切换亮暗主题">🌙</button>
    </nav>
  </div>
</header>
<main class="container admin-main">${body}</main>
<script src="/static/app.js"></script>
</body>
</html>`;
}

export function adminLoginPage(error: string): string {
  return `${pageHead("登录 - 博客后台")}
<main class="container login-wrap">
  <div class="login-box">
    <div class="login-head">
      ${siteLogo()}
      <h1>博客后台</h1>
    </div>
    <p class="login-sub">登录管理文章与发布</p>
    ${error ? `<p class="form-error">${esc(error)}</p>` : ""}
    <form action="/admin/login" method="post">
      <label>密码
        <input type="password" name="password" required autofocus>
      </label>
      <button type="submit" class="btn btn-primary">登 录</button>
    </form>
  </div>
</main>
</body>
</html>`;
}

/** 后台统计卡片 */
export function statCards(stats: { total: number; published: number; draft: number; obsidian: number }): string {
  return `<div class="stat-cards">
  <div class="stat-card stat-total"><span class="stat-num">${stats.total}</span><span class="stat-label">全部文章</span></div>
  <div class="stat-card stat-pub"><span class="stat-num">${stats.published}</span><span class="stat-label">已发布</span></div>
  <div class="stat-card stat-draft"><span class="stat-num">${stats.draft}</span><span class="stat-label">草稿</span></div>
  <div class="stat-card stat-obs"><span class="stat-num">${stats.obsidian}</span><span class="stat-label">Obsidian 来源</span></div>
</div>`;
}

/** 文章编辑表单（新建/编辑共用），返回的字段值均为已转义 HTML */
export function editorForm(p: Partial<PostRow> | null): string {
  const title = esc(p?.title ?? "");
  const slug = esc(p?.slug ?? "");
  const summary = esc(p?.summary ?? "");
  const tags = esc(parseTags(p?.tags ?? "[]").join(", "));
  const content = esc(p?.content_md ?? "");
  const status = p?.status === "draft" ? "draft" : "published";
  const postId = p?.id ?? "";
  return `<form id="post-editor" class="editor-form" data-post-id="${postId}">
  <div class="editor-fields">
    <div class="editor-section">
      <div class="editor-section-title">基本信息</div>
      <label>标题 <input name="title" value="${title}" required></label>
      <label>Slug（留空自动生成）<input name="slug" value="${slug}"></label>
      <label>摘要 <textarea name="summary" rows="2">${summary}</textarea></label>
      <label>标签（逗号分隔）<input name="tags" value="${tags}"></label>
      <label>状态
        <select name="status">
          <option value="published" ${status === "published" ? "selected" : ""}>发布</option>
          <option value="draft" ${status === "draft" ? "selected" : ""}>草稿</option>
        </select>
      </label>
    </div>
    <div class="editor-section">
      <div class="editor-section-title">正文（Markdown）</div>
      <textarea name="content" rows="16" required>${content}</textarea>
    </div>
    <div class="editor-actions">
      <button type="submit" class="btn btn-primary">保存文章</button>
      ${postId ? `<a class="btn" href="/post/${esc(p?.slug ?? "")}" target="_blank">查看</a>` : ""}
    </div>
  </div>
  <div class="editor-preview">
    <div class="editor-preview-label">实时预览</div>
    <div id="preview" class="markdown-body"></div>
  </div>
</form>
<script src="/static/marked.min.js"></script>`;
}

/** 后台文章管理表格 */
export function dashboardTable(rows: PostRow[]): string {
  if (rows.length === 0) {
    return `<p class="empty-hint">还没有文章。去 <a href="/admin/new">写一篇</a>，或把 .md 文件放进 Obsidian 的「发布」文件夹。</p>`;
  }
  const trs = rows
    .map((p) => {
      const status = p.status === "published" ? "已发布" : "草稿";
      const statusCls = p.status === "published" ? "ok" : "draft";
      const source = p.source === "obsidian" ? "Obsidian" : "后台";
      return `<tr>
  <td><a href="/post/${encodeURIComponent(p.slug)}" target="_blank">${esc(p.title)}</a></td>
  <td><span class="badge ${statusCls}">${status}</span></td>
  <td>${source}</td>
  <td>${esc(fmtDate(p.published_at))}</td>
  <td class="row-actions">
    <button class="btn btn-small" data-action="publish" data-id="${p.id}" data-status="${p.status === "published" ? "draft" : "published"}">
      ${p.status === "published" ? "下架" : "发布"}
    </button>
    <a class="btn btn-small" href="/admin/edit/${p.id}">编辑</a>
    <button class="btn btn-small btn-danger" data-action="delete" data-id="${p.id}">删除</button>
  </td>
</tr>`;
    })
    .join("");
  return `<table class="admin-table">
  <thead><tr><th>标题</th><th>状态</th><th>来源</th><th>发布日期</th><th>操作</th></tr></thead>
  <tbody>${trs}</tbody>
</table>`;
}

/** RSS 2.0 构建（纯函数，便于测试） */
export function buildRss(posts: PostRow[], siteUrl: string, siteTitle = "我的博客"): string {
  const items = posts
    .map((p) => {
      const link = `${siteUrl}/post/${encodeURIComponent(p.slug)}`;
      const pubDate = p.published_at
        ? new Date(p.published_at + "T00:00:00Z").toUTCString()
        : new Date().toUTCString();
      return `<item>
  <title><![CDATA[${p.title}]]></title>
  <link>${esc(link)}</link>
  <guid isPermaLink="true">${esc(link)}</guid>
  <pubDate>${pubDate}</pubDate>
  <description><![CDATA[${p.content_html}]]></description>
</item>`;
    })
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
  <title>${esc(siteTitle)}</title>
  <link>${esc(siteUrl)}</link>
  <description>个人博客 RSS</description>
  <atom:link href="${esc(siteUrl)}/feed.xml" rel="self" type="application/rss+xml"/>
  <language>zh-CN</language>
${items}
</channel>
</rss>`;
}

export function siteUrl(): string {
  return config.siteUrl;
}
