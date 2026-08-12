import { createHmac, timingSafeEqual } from "node:crypto";
import { config } from "./config";

export const COOKIE_NAME = "blog_session";

function b64url(input: string): string {
  return Buffer.from(input, "utf8").toString("base64url");
}

/** 签发 session：base64url(payload).HMAC-SHA256(payload) */
export function issueToken(): string {
  const payload = b64url(
    JSON.stringify({ exp: Date.now() + config.sessionTtlMs })
  );
  const sig = createHmac("sha256", config.sessionSecret)
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

/** 校验 session token（签名 + 过期时间） */
export function verifySession(token: string | undefined | null): boolean {
  if (!token) return false;
  const idx = token.lastIndexOf(".");
  if (idx <= 0) return false;
  const payload = token.slice(0, idx);
  const sig = token.slice(idx + 1);
  const expected = createHmac("sha256", config.sessionSecret)
    .update(payload)
    .digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return typeof data.exp === "number" && data.exp > Date.now();
  } catch {
    return false;
  }
}

/** 常量时间比较，防时序攻击 */
export function verifyPassword(input: string): boolean {
  const a = Buffer.from(input);
  const b = Buffer.from(config.adminPassword);
  return a.length === b.length && timingSafeEqual(a, b);
}
