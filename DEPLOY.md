# 部署到线上服务器（本地 Obsidian → 线上博客）

采用 **Git 桥**方案：复用你现有的 **Gitee 主仓库**（obsidian-vault，obsidian-git 插件自动备份推送），服务器用 git **sparse-checkout 只拉取「发布」文件夹**，博客的兜底扫描自动同步新文章（最长延迟约 2 分钟）。

```
本地 Obsidian 写文章（发布/ 文件夹）
  └─ obsidian-git 自动备份 ──push──▶ Gitee: WangJingXuan/obsidian-vault
                                          │ git pull（服务器 cron 每分钟，sparse-checkout 只更新 发布/）
                                          ▼
                             服务器工作副本 /srv/blog-publish/发布/
                                          │ 博客 60s 兜底扫描
                                          ▼
                                    线上博客自动更新
```

## 零、一键部署（推荐）

把博客代码推到你的 Git 仓库后，在**新服务器**上执行（脚本会自动装环境）：

```bash
# 1. 拿到脚本（博客仓库 clone 后自带 scripts/deploy.sh）
git clone <博客项目仓库> /tmp/blog-deploy && cd /tmp/blog-deploy

# 2. 一键部署（root 或 sudo；按需填环境变量）
sudo BLOG_REPO=<博客项目仓库> \
     OBSIDIAN_REPO=https://gitee.com/WangJingXuan/obsidian-vault.git \
     SITE_DOMAIN=example.com \
     ADMIN_PASSWORD=你的强密码 \
     bash scripts/deploy.sh
```

脚本自动完成：系统依赖 → Bun → 博客代码 → sparse-checkout 发布内容 → `.env`（密码自动生成或指定）→ systemd 常驻 → cron 每分钟拉取 → nginx 反代（给了 SITE_DOMAIN 才配）→ 健康检查。**幂等**，可重复执行更新。

> 首次 clone obsidian-vault（私有仓库）会提示输入 Gitee 用户名 + 私人令牌，输入一次后凭据被记住。

## 一、本地（已就绪，零额外操作）

- 「发布」文件夹已是主仓库一部分（`发布/vue2/` 等），obsidian-git 插件每次自动备份时一并提交推送
- 手动兜底（可选）：`bun run publish:push`（博客项目目录下执行，add 发布/ → commit → push）
- 删除文章 = 本地删文件 → 推送后服务器自动下架

## 二、服务器准备（Ubuntu + nginx 示例）

### 1. 安装 Bun

```bash
curl -fsSL https://bun.sh/install | bash
```

### 2. 拉取博客项目

```bash
git clone <博客项目仓库> /srv/blog
cd /srv/blog && bun install
```

### 3. 拉取 Obsidian 仓库（sparse-checkout 只取发布文件夹）

```bash
git clone --no-checkout https://gitee.com/WangJingXuan/obsidian-vault.git /srv/blog-publish
cd /srv/blog-publish
git sparse-checkout init --no-cone
git sparse-checkout set '发布/*'
git checkout
# 工作区只剩 发布/ 目录；备忘录/账号密码等敏感内容不会落地服务器
```

> 服务器 git 凭据：建议在服务器上 `git config --global credential.helper store` 后首次 pull 输入 Gitee 用户名 + **私人令牌**（不要用仓库 URL 里嵌 token 的方式）。

### 4. 配置 .env

```bash
cd /srv/blog && cp .env.example .env
```

```env
PORT=3000
HOST=127.0.0.1
ADMIN_PASSWORD=服务器上用强密码
SESSION_SECRET=留空自动生成
SITE_URL=https://你的域名
OBSIDIAN_VAULT=/srv/blog-publish          # sparse-checkout 工作副本根
OBSIDIAN_WATCH_DIR=发布                    # 相对路径：/srv/blog-publish/发布
DB_PATH=/srv/blog-data/blog.db             # 数据库放持久化目录
```

### 5. 定时拉取（cron 每分钟）

```bash
crontab -e
```

```cron
* * * * * cd /srv/blog-publish && git pull -q --ff-only 2>/dev/null || true
```

博客自身的 60 秒兜底扫描会自动同步新文件，无需额外操作。

### 6. 常驻运行（systemd）

```ini
# /etc/systemd/system/blog.service
[Unit]
Description=Blog
After=network.target

[Service]
WorkingDirectory=/srv/blog
ExecStart=/root/.bun/bin/bun run src/index.ts
Restart=always
Environment=PATH=/root/.bun/bin:/usr/local/bin:/usr/bin

[Install]
WantedBy=multi-user.target
```

```bash
systemctl daemon-reload
systemctl enable --now blog
```

### 7. nginx 反代

```nginx
server {
    listen 80;
    server_name 你的域名;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}
```

### 8. 首次启动

```bash
systemctl start blog
journalctl -u blog -f    # 确认 [obsidian] 首次同步成功
```

## 三、日常发布流程

1. 在 Obsidian「发布」文件夹写/改/删文章（frontmatter：title/summary/tags/status/date）
2. 等待 obsidian-git 自动备份推送（或手动 `bun run publish:push`）
3. 服务器 cron 拉取 → 最长 2 分钟内博客更新
4. 想立即上线：后台「从 Obsidian 同步」按钮手动触发

## 四、安全提示

- ⚠️ 你的本地 `git remote -v` 里 **URL 内嵌了 Gitee 明文令牌**（`https://用户名:令牌@gitee.com/...`），令牌已出现在 git 配置中，建议：到 Gitee 撤销该令牌 → 重新生成 → 用 credential helper 方式配置（`git config --global credential.helper store`），并更新 remote URL 为不含令牌的地址
- 服务器 clone 的是整个仓库历史（sparse-checkout 只影响工作区），所以 **不要把敏感文件提交进仓库**（备忘录/账号密码.md 当前未被追踪，继续保持）
- 仓库必须是**私有**，不要误改公开

## 五、故障排查

| 症状 | 处理 |
| --- | --- |
| 博客没更新 | 服务器手动 `cd /srv/blog-publish && git pull` 看是否拉取成功；后台点「从 Obsidian 同步」 |
| 服务器上发布目录为空 | 检查 sparse-checkout 是否执行成功：`ls /srv/blog-publish/发布/` |
| push 被拒（远端有新提交） | obsidian-git 一般自动处理；手动 `git pull --rebase` 后重推 |
| 服务器重启后文章丢失 | 检查 DB_PATH 是否指向持久化目录 |
| 需要立即发布 | 后台「从 Obsidian 同步」手动触发全量扫描 |
