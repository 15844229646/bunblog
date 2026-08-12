/**
 * 发布推送脚本（手动兜底）
 * 运行：bun run publish:push
 * 说明：主发布链路由 Obsidian 的 obsidian-git 插件自动备份推送（vault 主仓库）。
 *       此脚本手动触发：add 发布/ → commit → push，供未装插件或需要立即推送时使用。
 */
import { execSync } from "node:child_process";
import { join } from "node:path";
import { config } from "./config";

const vault = config.obsidianVault; // vault 主仓库
const publishDir = join(vault, config.obsidianWatchDir);

function sh(cmd: string): string {
  try {
    return execSync(cmd, { cwd: vault, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  } catch (e) {
    const msg = e instanceof Error ? (e as Error & { stderr?: string }).stderr?.trim() || e.message : String(e);
    throw new Error(msg.split("\n").slice(-2).join("\n"));
  }
}

try {
  // 检查发布文件夹是否有改动
  const changes = sh(`git status --porcelain -- "${publishDir}"`);
  if (!changes) {
    console.log("[publish] 发布文件夹没有改动，跳过");
    process.exit(0);
  }

  sh(`git add -- "${publishDir}"`);
  const time = new Date().toISOString().slice(0, 16).replace("T", " ");
  sh(`git commit -m "publish: ${time}"`);

  let remote = "";
  try {
    remote = sh("git remote get-url origin");
  } catch {
    console.log("[publish] 已本地提交，但未配置远端。请先配置 git remote add origin <仓库地址>");
    process.exit(0);
  }

  sh("git push origin HEAD");
  console.log(`[publish] 已推送 ${new Date().toISOString()} → ${remote.replace(/\/\/[^@]+@/, "//***@")}`);
} catch (e) {
  console.error("[publish] 失败:", e instanceof Error ? e.message : e);
  process.exit(1);
}
