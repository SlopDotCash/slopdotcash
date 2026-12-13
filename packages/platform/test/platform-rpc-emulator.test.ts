import { afterEach, describe, expect, it } from "vitest";
import { Request } from "miniflare";
import { createRpcEmulator, type RpcEmulator } from "../src/testing/emulate/rpc.ts";
import { providerFake } from "../src/testing/providers.ts";

describe("createRpcEmulator eth_getCode", () => {
  let emulator: RpcEmulator | undefined;

  afterEach(async () => {
    await emulator?.stop();
    emulator = undefined;
  });

  it('returns 0x for an unseeded address and the seeded code for a seeded address (spec/frontend/provisionalVault.md, "Included deposits are received pending finality only when there is an exact deposit event")', async () => {
    emulator = await createRpcEmulator();
    const origin = emulator.origin;
    const rpc = async (method: string, params: readonly unknown[]) => {
      const res = await fetch(`${origin}/evm/base`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      });
      return (await res.json()) as { readonly result?: unknown };
    };

    const unseeded = await rpc("eth_getCode", ["0x0000000000000000000000000000000000000001", "latest"]);
    expect(unseeded.result).toBe("0x");

    const seedRes = await fetch(`${origin}/__control/seed`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        family: "evm",
        key: "base",
        codes: { "0x00000000000000000000000000000000000000aa": "0x600060005260206000f3" },
      }),
    });
    expect(seedRes.status).toBe(200);
    const seeded = await rpc("eth_getCode", ["0x00000000000000000000000000000000000000aa", "latest"]);
    expect(seeded.result).toBe("0x600060005260206000f3");
  });
});

describe("provider fake request validation", () => {
  it('refuses a fractional or non-positive token limit or an empty conversation without consuming the scripted reply, and answers a well-formed call (spec/slopbot/review.md, "Each call is recorded free, and only a Surplus spending denial blocks the route")', async () => {
    const fake = providerFake();
    fake.reply(() => true, { text: "ok" });
    const ask = (path: string, body: Record<string, unknown>) =>
      fake.handler(new Request(`https://api.surplusintelligence.ai${path}`, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer test" }, body: JSON.stringify(body) }));
    const messages = [{ role: "user", content: "hi" }];
    expect((await ask("/anthropic/v1/messages", { model: "m", max_tokens: 1.5, messages })).status).toBe(400);
    expect((await ask("/anthropic/v1/messages", { model: "m", max_tokens: 0, messages })).status).toBe(400);
    expect((await ask("/anthropic/v1/messages", { model: "m", max_tokens: 100, messages: [] })).status).toBe(400);
    expect((await ask("/v1/responses", { model: "m", max_output_tokens: -1, input: "hi" })).status).toBe(400);
    expect((await ask("/v1/responses", { model: "m", input: [] })).status).toBe(400);
    expect((await ask("/anthropic/v1/messages", { model: "m", max_tokens: 100, messages })).status).toBe(200);
  });
});
