import { describe, expect, test } from "bun:test";
import { createHmac } from "node:crypto";
import { issueToken, verifyPassword, verifySession } from "../auth";
import { config } from "../config";

describe("session token", () => {
  test("签发后可校验", () => {
    const token = issueToken();
    expect(verifySession(token)).toBe(true);
  });

  test("篡改签名后校验失败", () => {
    const token = issueToken();
    const [payload] = token.split(".");
    expect(verifySession(`${payload}.tampered-sig`)).toBe(false);
  });

  test("空值/垃圾输入不通过", () => {
    expect(verifySession(null)).toBe(false);
    expect(verifySession(undefined)).toBe(false);
    expect(verifySession("")).toBe(false);
    expect(verifySession("not-a-token")).toBe(false);
  });

  test("签名正确但已过期的 token 不通过", () => {
    const payload = Buffer.from(
      JSON.stringify({ exp: Date.now() - 1000 })
    ).toString("base64url");
    const sig = createHmac("sha256", config.sessionSecret)
      .update(payload)
      .digest("base64url");
    expect(verifySession(`${payload}.${sig}`)).toBe(false);
  });
});

describe("密码校验", () => {
  test("错误密码不通过", () => {
    expect(verifyPassword("definitely-wrong")).toBe(false);
  });
  test("正确密码通过（来自 .env）", () => {
    expect(verifyPassword(config.adminPassword)).toBe(true);
  });
});
