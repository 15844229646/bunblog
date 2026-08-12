import { Hono } from "hono";
import { serveStatic } from "hono/bun";
import { join } from "node:path";
import { config } from "./config";
import { syncer } from "./syncer";
import { admin } from "./routes/admin";
import { api } from "./routes/api";
import { blog } from "./routes/blog";
import { feed } from "./routes/feed";

// 启动时全量扫描 Obsidian 发布目录（随后由 fs.watch 接管增量）
const initial = syncer.scanAll();
console.log(
  `[obsidian] 首次同步完成：新增/更新 ${initial.synced} 篇，下架 ${initial.removed} 篇`
);

const app = new Hono();

// 静态资源：src/public/* → /static/*
app.get(
  "/static/*",
  serveStatic({
    root: join(import.meta.dir, "public"),
    rewriteRequestPath: (p) => p.replace(/^\/static/, ""),
  })
);

app.route("/", blog);
app.route("/", feed);
app.route("/admin", admin);
app.route("/api", api);

console.log(
  `[blog] 服务已启动: http://${config.host}:${config.port}  （后台: /admin）`
);

export default {
  port: config.port,
  hostname: config.host,
  fetch: app.fetch,
};
