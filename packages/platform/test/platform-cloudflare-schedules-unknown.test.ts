import { Request } from "miniflare";
import { describe, expect, it } from "vitest";
import { cloudflareApi } from "../src/testing/cloudflare.ts";

describe("platform Cloudflare fake schedules", () => {
  it("refuses reading or writing schedules for a script that does not exist", async () => {
    const api = cloudflareApi();
    const url = "https://api.cloudflare.com/client/v4/accounts/account-test/workers/scripts/ghost/schedules";
    const headers = { authorization: "Bearer token-test", "content-type": "application/json" };
    const put = await api.handler(
      new Request(url, { method: "PUT", headers, body: JSON.stringify([{ cron: "0 0 * * *" }]) }),
    );
    expect(put.status).toBe(404);
    const get = await api.handler(new Request(url, { headers }));
    expect(get.status).toBe(404);
    expect(api.state.schedules).toEqual({});
  });
});
