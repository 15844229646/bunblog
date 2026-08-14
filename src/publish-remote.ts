/**
 * 发布内容远程同步（上传 API 方案）
 * 运行：bun run publish:remote
 * 行为：扫描 Obsidian 发布文件夹 → 全量上传 .md 到服务器（新增/修改）
 *       本地删除的文件 → 调用服务器删除接口下架。
 * 配置：.env 里 BLOG_SERVER_URL（服务器地址）+ UPLOAD_TOKEN（与服务器一致）
 *      本地状态记录于 .publish-state.json（首次运行不删除任何远端文章）
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { config } from "./config";

const server = (Bun.env.BLOG_SERVER_URL ?? "http://127.0.0.1:3000").replace(/\/+$/, "");
const token = config.uploadToken;
const dir = config.obsidianPublishDir;
const STATE_FILE = join(import.meta.dir, "..", ".publish-state.json");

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

async function callUpload(body: Record<string, unknown>): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`${server}/api/upload`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-upload-token": token,
      },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) return { ok: false, error: data.error ?? `HTTP ${res.status}` };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}

async function main(): Promise<void> {
  if (!token) {
    console.error("[publish:remote] .env 缺少 UPLOAD_TOKEN（需与服务器一致）");
    process.exit(1);
  }
  if (!existsSync(dir)) {
    console.error(`[publish:remote] 发布目录不存在: ${dir}`);
    process.exit(1);
  }

  const files = mdFilesIn(dir).map((abs) => ({ abs, rel: relative(dir, abs).replace(/\\/g, "/") }));

  // 1. 上传/更新所有 .md
  let ok = 0;
  let fail = 0;
  for (const f of files) {
    const md = readFileSync(f.abs, "utf8");
    const r = await callUpload({ md, filename: basename(f.abs) });
    if (r.ok) {
      ok++;
      console.log(`✅ ${f.rel}`);
    } else {
      fail++;
      console.error(`❌ ${f.rel}: ${r.error}`);
    }
  }

  // 2. 对比上次状态，删除本地已移除的文件
  const prev: string[] = existsSync(STATE_FILE) ? (JSON.parse(readFileSync(STATE_FILE, "utf8")) as string[]) : [];
  const nowRels = files.map((f) => f.rel);
  const removed = prev.filter((r) => !nowRels.includes(r));
  let delOk = 0;
  for (const r of removed) {
    const slug = basename(r).replace(/\.md$/i, "");
    const res = await callUpload({ action: "delete", slug });
    if (res.ok) {
      delOk++;
      console.log(`🗑 ${r}`);
    } else {
      console.error(`❌ 删除失败 ${r}: ${res.error}`);
    }
  }

  // 3. 写状态
  mkdirSync(dirname(STATE_FILE), { recursive: true });
  writeFileSync(STATE_FILE, JSON.stringify(nowRels, null, 2), "utf8");

  console.log(`\n[完成] 上传 ${ok} 篇（失败 ${fail}），下架 ${delOk} 篇 → ${server}`);
  if (fail > 0 || removed.length - delOk > 0) process.exitCode = 1;
}

main();