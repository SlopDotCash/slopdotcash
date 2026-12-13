import { afterEach, describe, expect, it } from "vitest";
import { createRpcEmulator, type RpcEmulator } from "../src/testing/emulate/rpc.ts";
import { drippingSite } from "../src/testing/quotes.ts";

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

describe("drippingSite silent path (run272)", () => {
  it('a fetch whose signal is already aborted rejects instead of hanging (spec/fees/conversion.md, "Story: Sign only a reserved, inspected, same-wallet send")', async () => {
    const site = drippingSite("/silent");
    const controller = new AbortController();
    controller.abort();
    await expect(site.fetch("https://example.test/silent", { signal: controller.signal })).rejects.toThrow(/aborted/);
    await expect(site.fetch(new Request("https://example.test/silent", { signal: controller.signal }))).rejects.toThrow(/aborted/);
    await expect(site.fetch("https://example.test/other", { signal: controller.signal })).rejects.toThrow(/aborted/);
    const custom = new AbortController();
    custom.abort(new Error("custom stop"));
    await expect(site.fetch("https://example.test/other", { signal: custom.signal })).rejects.toThrow("custom stop");
  });
});
