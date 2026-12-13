import { Request } from "miniflare";
import { describe, expect, it } from "vitest";
import { cloudflareApi } from "../src/testing/cloudflare.ts";

describe("Cloudflare fake bearer scheme", () => {
  it("accepts the bearer scheme in any letter case and still refuses a missing or other scheme", async () => {
    const api = cloudflareApi();
    const call = (authorization?: string) => api.handler(new Request(
      "https://api.cloudflare.com/client/v4/user/tokens/verify",
      { headers: authorization === undefined ? {} : { authorization } },
    ));
    expect((await call("Bearer token")).status).toBe(200);
    expect((await call("bearer token")).status).toBe(200);
    expect((await call("BEARER token")).status).toBe(200);
    expect((await call("Bearer")).status).toBe(401);
    expect((await call("Basic token")).status).toBe(401);
    expect((await call()).status).toBe(401);
  });
});
