import matter from "gray-matter";
import { marked } from "marked";
import { markedHighlight } from "marked-highlight";
import hljs from "highlight.js";

// 代码块语法高亮：服务端渲染时直接产出带 hljs 类名的 HTML
marked.use(
  markedHighlight({
    langPrefix: "hljs language-",
    highlight(code, lang) {
      // vue 模板没有独立的 hljs 语言，映射到 xml（标签/属性/指令都能上色）
      const resolved = lang === "vue" ? "xml" : lang;
      const language = resolved && hljs.getLanguage(resolved) ? resolved : "plaintext";
      return hljs.highlight(code, { language }).value;
    },
  })
);

// 原生 HTML 一律转义输出（防文章内容里的裸标签（如 <script setup>）被当作真实标签
// 注入页面，导致 DOM 错乱/内容被吞）
marked.use({
  renderer: {
    html(token) {
      return token.text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
    },
  },
});

export function renderMarkdown(md: string): string {
  return marked.parse(md, { async: false }) as string;
}

export interface PostFrontmatter {
  title?: string;
  summary?: string;
  tags?: unknown;
  status?: string;
  date?: string;
}

export interface ParsedPost {
  title: string;
  summary: string;
  tags: string[];
  status: "published" | "draft";
  date: string | undefined;
  content: string;
}

/** frontmatter 里的 date 可能是 YAML Date 对象或字符串，统一规范为 YYYY-MM-DD */
function normalizeDate(d: unknown): string | undefined {
  if (d == null || d === "") return undefined;
  if (d instanceof Date && !isNaN(d.getTime())) {
    return d.toISOString().slice(0, 10);
  }
  const s = String(d).trim();
  return s.slice(0, 10) || undefined;
}

/** 解析 Obsidian 文章：YAML frontmatter + markdown 正文 */
export function parsePostFile(raw: string): ParsedPost {
  const { data, content } = matter(raw);
  const fm = data as PostFrontmatter;
  return {
    title: (fm.title ?? "").trim(),
    summary: (fm.summary ?? "").trim(),
    tags: normalizeTags(fm.tags),
    status: fm.status === "draft" ? "draft" : "published",
    date: normalizeDate(fm.date),
    content: content.trim(),
  };
}

/** 标签归一化：支持数组 / 逗号（中英文）/顿号分隔 */
export function normalizeTags(tags: unknown): string[] {
  if (Array.isArray(tags)) {
    return tags.map(String).map((s) => s.trim()).filter(Boolean);
  }
  if (typeof tags === "string") {
    return tags
      .split(/[,，、\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

/** 从标题生成 slug：保留中文/字母/数字，其余转连字符 */
export function slugify(title: string): string {
  const slug = title
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "";
}
