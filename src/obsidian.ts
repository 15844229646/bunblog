import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  watch,
} from "node:fs";
import { basename, join } from "node:path";
import type { Repo } from "./db";
import { parsePostFile, renderMarkdown } from "./markdown";

export interface SyncResult {
  synced: number;
  removed: number;
}

export interface Syncer {
  /** 全量扫描 watch 目录，同步/下架，返回统计 */
  scanAll(): SyncResult;
  /** 停止监听与定时兜底扫描 */
  stop(): void;
}

/**
 * Obsidian 发布目录同步器。
 * - 启动全量扫描 + fs.watch 递归监听（300ms 防抖）
 * - 60s 定时兜底全量扫描（防 Windows 上偶发漏事件）
 * - 只操作 watch 目录内的文件，绝不触碰 vault 其他内容
 */
export function createSyncer(repo: Repo, dir: string): Syncer {
  mkdirSync(dir, { recursive: true });

  const timers = new Map<string, ReturnType<typeof setTimeout>>();

  function mdFilesIn(root: string): string[] {
    const out: string[] = [];
    for (const name of readdirSync(root)) {
      const p = join(root, name);
      const st = statSync(p, { throwIfNoEntry: false });
      if (!st) continue;
      if (st.isDirectory()) out.push(...mdFilesIn(p));
      else if (name.toLowerCase().endsWith(".md")) out.push(p);
    }
    return out;
  }

  /** 单个 .md 文件 → 解析 frontmatter → 写入/更新数据库 */
  function syncFile(absPath: string): void {
    const raw = readFileSync(absPath, "utf8");
    const parsed = parsePostFile(raw);
    const name = basename(absPath, ".md").trim();
    const slug = name || `post-${Date.now().toString(36)}`;
    const title = parsed.title || name;
    const publishedAt =
      parsed.date ?? statSync(absPath).mtime.toISOString().slice(0, 10);
    repo.upsertFromObsidian({
      source: "obsidian",
      sourcePath: absPath,
      slug,
      title,
      summary: parsed.summary,
      tags: parsed.tags,
      status: parsed.status,
      contentMd: parsed.content,
      contentHtml: renderMarkdown(parsed.content),
      publishedAt,
    });
  }

  // 处理 watch 事件：具体文件走增量，filename 为空（Windows rename 事件常见）则整目录兜底
  let fullRescanTimer: ReturnType<typeof setTimeout> | null = null;
  function handleEvent(filename: string | null): void {
    if (!filename) {
      if (fullRescanTimer) clearTimeout(fullRescanTimer);
      fullRescanTimer = setTimeout(() => {
        fullRescanTimer = null;
        try {
          scanAll();
        } catch (err) {
          console.warn("[obsidian] 事件兜底扫描失败:", err);
        }
      }, 300);
      return;
    }
    if (!filename.toLowerCase().endsWith(".md")) return;
    const abs = join(dir, filename);
    clearTimeout(timers.get(abs));
    timers.set(
      abs,
      setTimeout(() => {
        timers.delete(abs);
        try {
          const st = statSync(abs, { throwIfNoEntry: false });
          if (st?.isFile()) syncFile(abs);
          else repo.removeBySourcePath(abs);
        } catch (err) {
          console.warn(`[obsidian] 同步文件失败 ${abs}:`, err);
        }
      }, 300)
    );
  }

  const watcher = watch(dir, { recursive: true }, (event, filename) => {
    handleEvent(filename);
  });
  watcher.on("error", (err) => {
    console.warn("[obsidian] 文件监听出错，依赖兜底扫描:", err);
  });

  // 兜底：60s 全量扫描，修复漏掉的事件（Obsidian 保存方式偶发触发不了 watch）
  const interval = setInterval(() => {
    try {
      scanAll();
    } catch (err) {
      console.warn("[obsidian] 兜底扫描失败:", err);
    }
  }, 60_000);

  function scanAll(): SyncResult {
    const files = mdFilesIn(dir);
    let synced = 0;
    for (const p of files) {
      try {
        syncFile(p);
        synced++;
      } catch (err) {
        console.warn(`[obsidian] 同步失败 ${p}:`, err);
      }
    }
    const removed = repo.pruneObsidian(new Set(files));
    if (removed > 0) console.log(`[obsidian] 下架 ${removed} 篇已删除的文章`);
    return { synced, removed };
  }

  return {
    scanAll,
    stop() {
      clearInterval(interval);
      watcher.close();
      for (const t of timers.values()) clearTimeout(t);
    },
  };
}
