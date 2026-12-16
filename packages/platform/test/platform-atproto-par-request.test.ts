import { describe, expect, it } from "vitest";
import { atprotoDefaults, createAtprotoEmulator } from "../src/testing/emulate/atproto.ts";
describe("atproto pushed authorization", () => {
  it("each pushed authorization request names its own request uri", async () => {
    const emulator = await createAtprotoEmulator();
    try {
      const dpop = `x.${Buffer.from(JSON.stringify({ nonce: atprotoDefaults.authNonce })).toString("base64url")}.y`;
      const ask = async () => {
        const response = await fetch(`${emulator.origin}/oauth/par`, { method: "POST", headers: { dpop, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: "client" }) });
        expect(response.status).toBe(201);
        return ((await response.json()) as { request_uri: string }).request_uri;
      };
      const first = await ask();
      const second = await ask();
      expect(second).not.toBe(first);
    } finally {
      await emulator.stop();
    }
  });
});
