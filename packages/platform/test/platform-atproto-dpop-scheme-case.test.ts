import { describe, expect, it } from "vitest";
import { createAtprotoEmulator } from "../src/testing/emulate/atproto.ts";

const dpop = (nonce: string) => `x.${Buffer.from(JSON.stringify({ nonce }), "utf8").toString("base64url")}.y`;

describe("atproto emulator DPoP authorization", () => {
  it("accepts the DPoP scheme in any case and still refuses another scheme", async () => {
    const service = await createAtprotoEmulator() as unknown as { origin: string; stop(): Promise<void> };
    try {
      const tokenResponse = await fetch(`${service.origin}/oauth/token`, {
        method: "POST",
        headers: { dpop: dpop("auth-nonce-1"), "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "authorization_code", code: "code-alice" }),
      });
      expect(tokenResponse.status).toBe(200);
      const issued = await tokenResponse.json() as { access_token: string };
      const create = async (authorization: string) => {
        const response = await fetch(`${service.origin}/xrpc/com.atproto.repo.createRecord`, {
          method: "POST",
          headers: { authorization, dpop: dpop("data-nonce-1"), "content-type": "application/json" },
          body: JSON.stringify({ collection: "app.bsky.feed.post", record: { text: "hi" } }),
        });
        await response.text();
        return response.status;
      };
      expect(await create(`dpop ${issued.access_token}`)).toBe(200);
      expect(await create(`DPOP ${issued.access_token}`)).toBe(200);
      expect(await create(`Bearer ${issued.access_token}`)).toBe(401);
    } finally {
      await service.stop();
    }
  });
});
