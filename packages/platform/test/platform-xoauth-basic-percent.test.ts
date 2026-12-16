import { describe, expect, it } from "vitest";
import { createXOAuthEmulator } from "../src/testing/emulate/xOAuth.ts";
describe("x oauth token client", () => {
  it("a malformed percent in basic credentials is bad credentials, not a crash", async () => {
    const emulator = await createXOAuthEmulator();
    try {
      emulator.registerClient("client", "secret");
      const ask = (credentials: string) => fetch(`${emulator.origin}/2/oauth2/token`, { method: "POST", headers: { authorization: `Basic ${Buffer.from(credentials).toString("base64")}`, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "authorization_code" }) });
      expect((await ask("client:100%")).status).toBe(401);
      expect((await ask("client:secret")).status).toBe(400);
    } finally {
      await emulator.stop();
    }
  });
});
