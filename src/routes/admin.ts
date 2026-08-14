import { Hono, type Context, type Next } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { COOKIE_NAME, issueToken, verifyPassword, verifySession } from "../auth";
import { repo } from "../db";
import { adminLoginPage, adminPage, dashboardTable, editorForm, esc, statCards } from "../views";

export const admin = new Hono();

// ---- 登录（无需认证） ----

admin.get("/login", (c) => {
  if (verifySession(getCookie(c, COOKIE_NAME))) return c.redirect("/admin");
  return c.html(adminLoginPage(""));
});

admin.post("/login", async (c) => {
  const form = await c.req.formData();
  const password = String(form.get("password") ?? "");
  if (verifyPassword(password)) {
    setCookie(c, COOKIE_NAME, issueToken(), {
      httpOnly: true,
      sameSite: "Lax",
      path: "/",
      maxAge: 7 * 24 * 3600,
    });
    return c.redirect("/admin");
  }
  return c.html(adminLoginPage("密码错误"), 401);
});

admin.get("/logout", (c) => {
  deleteCookie(c, COOKIE_NAME, { path: "/" });
  return c.redirect("/admin/login");
});

// ---- 以下全部需要登录 ----

async function requireAdmin(c: Context, next: Next) {
  const token = getCookie(c, COOKIE_NAME);
  if (!verifySession(token)) return c.redirect("/admin/login");
  return next();
}

admin.use("*", requireAdmin);

admin.get("/", (c) => {
  const rows = repo.allPosts();
  const stats = {
    total: rows.length,
    published: rows.filter((r) => r.status === "published").length,
    draft: rows.filter((r) => r.status === "draft").length,
    obsidian: rows.filter((r) => r.source === "obsidian" || r.source === "upload").length,
  };
  return c.html(adminPage("文章管理 - 博客后台", statCards(stats) + dashboardTable(rows)));
});

admin.get("/new", (c) => {
  return c.html(adminPage("写文章 - 博客后台", editorForm(null)));
});

admin.get("/edit/:id", (c) => {
  const post = repo.getById(Number(c.req.param("id")));
  if (!post) return c.notFound();
  return c.html(adminPage(`编辑 - ${esc(post.title)}`, editorForm(post)));
});
