import { Hono } from "hono";
import { repo } from "../db";
import { buildRss, siteUrl } from "../views";

export const feed = new Hono();

feed.get("/feed.xml", (c) => {
  const posts = repo.allPosts({ status: "published", limit: 20 });
  const xml = buildRss(posts, siteUrl());
  return c.body(xml, 200, {
    "Content-Type": "application/rss+xml; charset=utf-8",
  });
});
