import { randomBytes } from "node:crypto";
import { appendFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";

const ENV_PATH = join(import.meta.dir, "..", ".env");

// 首次启动时若缺少密钥/密码，自动生成随机值并持久化到 .env
function ensureSecret(name: string): string {
  const existing = Bun.env[name];
  if (existing) return existing;
  const secret = randomBytes(32).toString("hex");
  try {
    appendFileSync(ENV_PATH, `\n${name}=${secret}\n`);
    console.log(`[config] 已生成 ${name}，写入 .env（请妥善保管）`);
  } catch {
    console.warn(`[config] 无法写入 .env，${name} 仅本次运行有效`);
  }
  return secret;
}

export const config = {
  port: Number(Bun.env.PORT ?? 3000),
  host: Bun.env.HOST ?? "127.0.0.1",
  adminPassword: ensureSecret("ADMIN_PASSWORD"),
  sessionSecret: ensureSecret("SESSION_SECRET"),
  sessionTtlMs: 7 * 24 * 3600 * 1000, // 7 天
  siteUrl: (Bun.env.SITE_URL ?? "http://localhost:3000").replace(/\/+$/, ""),
  /** 发布内容上传令牌（本地 publish:remote 用，服务端校验） */
  uploadToken: Bun.env.UPLOAD_TOKEN ?? "",
  obsidianVault: Bun.env.OBSIDIAN_VAULT ?? "E:\\obsidian-dir",
  obsidianWatchDir: Bun.env.OBSIDIAN_WATCH_DIR ?? "发布",
  /** 发布目录最终路径：watchDir 为空串时直接监听 vault 目录本身；绝对路径则直接用（服务器部署：git clone 的工作副本） */
  obsidianPublishDir: (() => {
    const vault = Bun.env.OBSIDIAN_VAULT ?? "E:\\obsidian-dir";
    const w = Bun.env.OBSIDIAN_WATCH_DIR ?? "发布";
    if (w === "") return vault;
    if (isAbsolute(w)) return w;
    return join(vault, w);
  })(),
  dbPath: Bun.env.DB_PATH ?? join(import.meta.dir, "..", "blog.db"),
};
