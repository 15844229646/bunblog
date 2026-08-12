# 个人博客（Bun + Hono + SQLite + Obsidian 联动）

前后端一体的个人博客：管理后台发布文章，或把 Markdown 文件放进 Obsidian 的「发布」文件夹自动同步上站。

## 技术栈

- **Bun** 运行时（直接跑 TS，无需构建）＋ `bun:sqlite` 内置数据库
- **Hono** Web 框架（SSR 服务端渲染）
- **marked** + **highlight.js**：Markdown 渲染与代码高亮（服务端预渲染）
- **gray-matter**：解析 Obsidian 文章 YAML frontmatter

## 快速开始

```bash
bun install
bun run start        # 或 bun run dev（文件变更自动重启）
```

- 前台：http://localhost:3000
- 后台：http://localhost:3000/admin （首次启动自动生成管理员密码，见 `.env` 的 `ADMIN_PASSWORD`）

> 首次启动会自动在 Obsidian vault（`E:\obsidian-dir`）下创建「发布」文件夹并全量同步一次。

## 配置（.env）

| 变量 | 说明 | 默认 |
|---|---|---|
| `PORT` / `HOST` | 监听端口 / 地址 | `3000` / `127.0.0.1` |
| `ADMIN_PASSWORD` | 后台登录密码（留空则首次启动自动生成） | 自动生成 |
| `SESSION_SECRET` | 会话签名密钥（自动生成，勿泄露） | 自动生成 |
| `SITE_URL` | 站点地址，用于 RSS 链接 | `http://localhost:3000` |
| `OBSIDIAN_VAULT` | Obsidian 仓库根目录 | `E:\obsidian-dir` |
| `OBSIDIAN_WATCH_DIR` | 发布文件夹（相对 vault 根） | `发布` |
| `DB_PATH` | SQLite 文件路径 | `blog.db` |

## Obsidian 发布约定

1. 把文章 `.md` 放进 vault 的「发布」文件夹（子文件夹也支持）
2. 可选 YAML frontmatter：

```markdown
---
title: 文章标题（默认取文件名）
summary: 摘要（列表页展示）
tags: [bun, 后端]          # 或逗号/顿号分隔
status: draft              # 省略则视为 published
date: 2026-08-12           # 发布日期（默认取文件修改时间）
---

正文用 Markdown 书写……
```

3. 同步机制（三保险）：
   - 启动时全量扫描一次
   - 运行时 `fs.watch` 监听：新增/修改即发布或更新，删除即下架
   - 后台「从 Obsidian 同步」按钮手动触发；另有 60s 兜底扫描

⚠️ 只监听「发布」文件夹，不会触碰 vault 其他内容（含隐私笔记）。

## 功能

- **多风格主题（cookie 持久化，服务端渲染切换）**：
  - `terminal`（默认）：交互式终端 — 窗口标题栏、`>` 提示符 + 闪烁光标、命令式导航；底部输入行支持 `help` `ls` `cat <标题>` `tags` `grep <词>` `skin <主题>` `rss` `theme` `admin` 等命令，`↑/↓` 翻历史
  - `retro`：90s 复古窗口桌面 — Win95 质感（窗口标题栏/菜单栏/层叠窗口/底部任务栏 + 开始按钮 + 实时时钟）、资源管理器式文章行
  - 切换：复古主题任务栏"风格"下拉，或终端里输入 `skin terminal|retro`；默认跟随无 cookie 时的 `terminal`
- 文章列表、详情（代码高亮）、标签、按月归档、全文搜索、RSS（`/feed.xml`）；`cat` 命令通过公开 `/api/posts.json` 模糊匹配
- 后台（常规管理界面）：密码登录、文章新建/编辑（实时预览）/发布/下架/删除、Obsidian 手动同步
- 亮/暗双主题（每个风格主题都有）：导航 🌙/☀️ 切换，记忆偏好（localStorage），默认跟随系统

## 测试与类型检查

```bash
bun test           # 单元测试（frontmatter 解析/渲染/数据库同步/认证/RSS/生成器）
bun run typecheck  # tsc 类型检查
```

## Vue2 知识点文章生成器

数据驱动的批量内容生成模块：`src/vue2/` 存放 24 篇 Vue2 核心知识点文章数据，`src/generate-vue2.ts` 负责生成。

```bash
bun run vue2:generate   # 生成 24 篇 .md 到 Obsidian「发布/vue2/」→ 自动同步上博客
bun run vue2:dry        # 预览（不写入）
bun run vue2:generate --dir ./out   # 自定义输出目录
```

覆盖：模板语法 / computed·watch / class·style / 条件·列表渲染 / 事件 / 表单 v-model / 组件基础·通信·插槽 / 生命周期 / 指令 / 过滤器 / mixin / 插件 / 动态·异步组件 / render·JSX / Vue Router / Vuex / 响应式原理 / 虚拟 DOM·diff / 过渡动画 / keep-alive / 跨组件通信。每篇含概念 + 代码示例 + 常见坑 + 小结。

新增文章：在 `src/vue2/posts-a.ts`（或 posts-b.ts）追加一条数据即可。

## 目录结构

```
src/
├── index.ts         # 入口（路由装配 + 启动时全量同步）
├── config.ts        # 环境配置（自动生成密钥/密码）
├── db.ts            # SQLite 建表与仓储操作
├── markdown.ts      # frontmatter 解析 + Markdown 渲染 + slugify
├── auth.ts          # 密码登录 + HMAC session
├── obsidian.ts      # 发布目录同步器（watch + 全量扫描）
├── syncer.ts        # 同步器单例
├── views.ts         # SSR 模板 / 转义 / RSS 构建
├── routes/          # blog（前台）/ admin（后台页面）/ api（JSON）/ feed（RSS）
├── public/          # style.css（亮/暗双主题）/ app.js / theme.js / marked.min.js
└── test/            # bun:test 单元测试
```
