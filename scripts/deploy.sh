#!/usr/bin/env bash
# ============================================================
# 博客一键部署脚本（Ubuntu 20.04 / 22.04 / 24.04）
# 功能：装系统依赖 + Bun → 拉博客代码 → sparse-checkout 拉 Obsidian
#       发布内容 → 生成 .env → systemd 常驻 → cron 每分钟拉取 →
#       可选 nginx 反代 → 健康检查。幂等，可重复执行。
#
# 用法（root 或 sudo）：
#   BLOG_REPO=https://gitee.com/你的用户名/blog.git \
#   OBSIDIAN_REPO=https://gitee.com/你的用户名/obsidian-vault.git \
#   SITE_DOMAIN=example.com \
#   ADMIN_PASSWORD=你的强密码 \
#   bash scripts/deploy.sh
#
# 可选环境变量（均有默认值）：
#   BLOG_REPO       博客代码仓库地址（必填，clone 用）
#   OBSIDIAN_REPO    Obsidian vault 仓库（默认 Gitee obsidian-vault）
#   SITE_DOMAIN     域名（提供则配置 nginx 反代；留空仅本机访问）
#   PORT             服务端口（默认 3000）
#   BLOG_DIR         博客代码目录（默认 /srv/blog）
#   PUBLISH_DIR      发布内容工作副本（默认 /srv/blog-publish）
#   DATA_DIR         数据持久化目录（默认 /srv/blog-data）
#   ADMIN_PASSWORD   管理员密码（留空则自动生成并打印）
# ============================================================
set -euo pipefail

BLOG_REPO="${BLOG_REPO:-}"
OBSIDIAN_REPO="${OBSIDIAN_REPO:-https://gitee.com/WangJingXuan/obsidian-vault.git}"
SITE_DOMAIN="${SITE_DOMAIN:-}"
PORT="${PORT:-3000}"
BLOG_DIR="${BLOG_DIR:-/srv/blog}"
PUBLISH_DIR="${PUBLISH_DIR:-/srv/blog-publish}"
DATA_DIR="${DATA_DIR:-/srv/blog-data}"
ADMIN_PASSWORD="${ADMIN_PASSWORD:-}"

log()  { echo -e "\033[1;32m[deploy]\033[0m $*"; }
warn() { echo -e "\033[1;33m[deploy]\033[0m $*"; }
die()  { echo -e "\033[1;31m[deploy]\033[0m $*" >&2; exit 1; }

[[ $EUID -eq 0 ]] || die "请用 root 运行：sudo bash scripts/deploy.sh"
[[ -n "$BLOG_REPO" ]] || die "缺少 BLOG_REPO。请先把博客代码推到 Git 仓库，然后带上 BLOG_REPO=... 重跑"

# ---------- 1. 系统依赖 ----------
log "1/8 安装系统依赖（curl/unzip/git/openssl）..."
if command -v apt-get >/dev/null 2>&1; then
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -y -qq
  apt-get install -y -qq curl unzip git openssl >/dev/null
else
  warn "非 apt 系统：请先手动安装 curl、unzip、git、openssl，再继续"
fi

# ---------- 2. Bun ----------
log "2/8 安装 Bun..."
export PATH="$HOME/.bun/bin:$PATH"
if command -v bun >/dev/null 2>&1; then
  log "Bun 已存在：$(bun --version)"
else
  curl -fsSL https://bun.sh/install | bash
  export PATH="$HOME/.bun/bin:$PATH"
fi

# ---------- 3. 博客代码 ----------
log "3/8 拉取博客代码 → $BLOG_DIR"
mkdir -p "$BLOG_DIR" "$DATA_DIR"
if [[ -d "$BLOG_DIR/.git" ]]; then
  log "代码已存在，git pull 更新"
  git -C "$BLOG_DIR" pull --ff-only -q || warn "pull 失败（可能本地有改动），继续使用现有代码"
else
  git clone -q "$BLOG_REPO" "$BLOG_DIR"
fi

# ---------- 4. Obsidian 发布内容（sparse-checkout）----------
log "4/8 拉取 Obsidian 发布内容 → $PUBLISH_DIR（sparse-checkout 只取「发布」）"
if [[ -d "$PUBLISH_DIR/.git" ]]; then
  log "发布内容已存在，git pull 更新"
  git -C "$PUBLISH_DIR" pull --ff-only -q || warn "pull 失败，继续"
else
  git config --global credential.helper store   # 首次 clone 会提示输入 Gitee 用户名 + 私人令牌
  git clone -q --no-checkout "$OBSIDIAN_REPO" "$PUBLISH_DIR"
  git -C "$PUBLISH_DIR" sparse-checkout init --no-cone
  git -C "$PUBLISH_DIR" sparse-checkout set '发布/*'
  git -C "$PUBLISH_DIR" checkout -q
fi
[[ -d "$PUBLISH_DIR/发布" ]] || warn "「发布」目录为空？请检查 OBSIDIAN_REPO 仓库结构与 sparse-checkout"

# ---------- 5. 依赖 + .env ----------
log "5/8 安装项目依赖并生成 .env..."
cd "$BLOG_DIR"
bun install --silent
if [[ ! -f "$BLOG_DIR/.env" ]]; then
  PASS="$ADMIN_PASSWORD"
  [[ -n "$PASS" ]] || PASS="$(openssl rand -hex 12)"
  SECRET="$(openssl rand -hex 32)"
  cat > "$BLOG_DIR/.env" <<EOF
PORT=$PORT
HOST=127.0.0.1
ADMIN_PASSWORD=$PASS
SESSION_SECRET=$SECRET
SITE_URL=${SITE_DOMAIN:+https://$SITE_DOMAIN}
OBSIDIAN_VAULT=$PUBLISH_DIR
OBSIDIAN_WATCH_DIR=发布
DB_PATH=$DATA_DIR/blog.db
EOF
  log "已生成 .env"
  log "  管理员密码：$PASS  （记好！也可之后编辑 $BLOG_DIR/.env 修改）"
else
  warn ".env 已存在，跳过生成（如需改密码编辑 $BLOG_DIR/.env 后重启服务）"
fi

# ---------- 6. systemd 常驻 ----------
log "6/8 配置 systemd 服务..."
cat > /etc/systemd/system/blog.service <<EOF
[Unit]
Description=Blog
After=network.target

[Service]
WorkingDirectory=$BLOG_DIR
ExecStart=$HOME/.bun/bin/bun run src/index.ts
Restart=always
Environment=PATH=$HOME/.bun/bin:/usr/local/bin:/usr/bin

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable -q blog

# ---------- 7. cron 每分钟拉取 ----------
log "7/8 配置定时拉取（每分钟 git pull）..."
{
  crontab -l 2>/dev/null | grep -v "^# blog-publish-pull$" | grep -v "cd $PUBLISH_DIR && git pull"
  echo "# blog-publish-pull"
  echo "* * * * * cd $PUBLISH_DIR && git pull -q --ff-only 2>/dev/null || true"
} | crontab -
log "已写入 cron：* * * * * cd $PUBLISH_DIR && git pull"

# ---------- 8. nginx（可选）----------
if [[ -n "$SITE_DOMAIN" ]]; then
  log "8/8 配置 nginx 反代（$SITE_DOMAIN → 127.0.0.1:$PORT）..."
  command -v nginx >/dev/null 2>&1 || apt-get install -y -qq nginx >/dev/null
  cat > /etc/nginx/sites-available/blog <<EOF
server {
    listen 80;
    server_name $SITE_DOMAIN;
    location / {
        proxy_pass http://127.0.0.1:$PORT;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    }
}
EOF
  ln -sf /etc/nginx/sites-available/blog /etc/nginx/sites-enabled/blog
  rm -f /etc/nginx/sites-enabled/default
  nginx -t -q && systemctl reload nginx
  warn "HTTPS 未配置：域名解析生效后可运行 certbot --nginx 申请免费证书"
else
  log "8/8 未提供 SITE_DOMAIN，跳过 nginx（仅本机 http://127.0.0.1:$PORT 访问）"
fi

# ---------- 启动 + 健康检查 ----------
systemctl start blog
log "健康检查 http://127.0.0.1:$PORT/ ..."
OK=0
for i in $(seq 1 15); do
  if curl -fsS "http://127.0.0.1:$PORT/" >/dev/null 2>&1; then
    OK=1
    break
  fi
  sleep 2
done

if [[ $OK -eq 1 ]]; then
  log "✅ 部署完成！"
else
  warn "服务未在 30s 内就绪，请查看日志：journalctl -u blog -f"
fi

URL="${SITE_DOMAIN:-http://127.0.0.1:$PORT}"
log "前台：$URL"
log "后台：$URL/admin"
log "文章同步：Obsidian 写好 → 自动备份推送 → 服务器每分钟拉取 → 60s 内上线"
log "首次同步确认：journalctl -u blog 查看 [obsidian] 日志"
