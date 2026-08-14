# 部署到线上服务器（本地 Obsidian → 线上博客）

采用 **上传 API** 方案：本地「发布」文件夹通过 `bun run publish:remote` 全量同步到服务器（token 认证），服务器现有监听/同步逻辑自动入库。

> 原 Git 桥方案（Gitee 仓库）因 **Gitee 对香港服务器 IP 稳定封锁**（实测 30s 超时）已弃用；GitHub 镜像或上传 API 均可替代，当前选择上传 API。

```
本地 Obsidian 写文章（发布/ 文件夹）
  └─ bun run publish:remote（全量上传 + 本地状态对比删除）
          │ POST /api/upload（X-Upload-Token 认证）
          ▼
线上博客（SQLite）→ 立即上线 / 下架
```

## 零、一键部署（推荐）

```bash
sudo BLOG_REPO=<博客项目仓库> \
     SITE_DOMAIN=example.com \
     ADMIN_PASSWORD=你的强密码 \
     bash scripts/deploy.sh
```

脚本自动完成：系统依赖 → Bun → 博客代码 → `.env` → systemd 常驻 → nginx 反代（给了 SITE_DOMAIN 才配）→ 健康检查。幂等可重复执行。

> ⚠️ deploy.sh 默认会尝试 sparse-checkout 拉取 obsidian-vault（Git 桥残留步骤），香港服务器连不上 Gitee 时会卡住。**服务器部署后请用「手动部署」章节的步骤**（或修改 deploy.sh 跳过第 4 步）。

## 一、服务器手动部署（推荐步骤，已验证）

```bash
# 1. 依赖 + Bun
apt-get update && apt-get install -y curl unzip git openssl
curl -fsSL https://bun.sh/install | bash
export PATH="$HOME/.bun/bin:$PATH"

# 2. 代码（香港服务器连不上 Gitee 时：本地 tar 打包 scp 上传解压到 /srv/blog）
#    或：git clone <支持可达的仓库> /srv/blog

# 3. 依赖 + .env
cd /srv/blog && bun install
# .env 关键项：
#   PORT=3000  HOST=127.0.0.1（nginx 反代）
#   ADMIN_PASSWORD=<强密码>  SESSION_SECRET=<随机>
#   UPLOAD_TOKEN=<随机>（与本地 .env 一致）
#   OBSIDIAN_VAULT=/srv/blog-publish  OBSIDIAN_WATCH_DIR=（空，监听 vault 目录本身）
#   DB_PATH=/srv/blog-data/blog.db

# 4. systemd 常驻（见下方示例）
# 5. nginx 反代 80 → 127.0.0.1:3000
# 6. 防火墙：ufw allow 22/tcp 80/tcp 443/tcp && ufw --force enable
```

## 二、本地（已就绪）

- 发布文件夹：`E:\obsidian-dir\发布\`（含 vue2/ 子目录）
- **推送命令**：`cd 博客项目 && bun run publish:remote`
- 本地 `.env` 需要：`BLOG_SERVER_URL=http://服务器IP` + `UPLOAD_TOKEN=<与服务器一致>`
- 同步原理：扫描发布文件夹 → 上传全部 .md（新增/修改）→ 对比 `.publish-state.json` → 本地删除的文件自动下架
- 重命名文件会变成"删旧建新"，slug 以文件名（不含 .md）为准

## 三、日常发布流程

1. 在 Obsidian「发布」文件夹写/改/删文章（frontmatter：title/summary/tags/status/date）
2. `bun run publish:remote` → 线上立即更新/下架
3. 想定时自动同步：Windows 任务计划程序定时跑 `bun run publish:remote`

## 四、安全注意

- `UPLOAD_TOKEN` 是发布内容的唯一凭证，勿泄露；服务器和本地 `.env` 保持一致
- 服务器建议：SSH 改密钥登录（`PasswordAuthentication no`）、防火墙只开 22/80/443、3000 不对外
- 数据库在持久化目录（`/srv/blog-data`），备份该目录即可

## 五、故障排查

| 症状 | 处理 |
| --- | --- |
| publish:remote 报 token 无效 | 检查本地与服务器 `.env` 的 UPLOAD_TOKEN 是否一致 |
| 服务器重启后文章丢失 | 检查 DB_PATH 是否指向持久化目录 |
| 上传失败（网络） | 重跑 publish:remote（幂等，不会重复插入） |
| 文章没更新 | 服务器 `systemctl restart blog` 后重跑同步 |
