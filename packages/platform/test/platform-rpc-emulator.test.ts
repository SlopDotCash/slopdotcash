import { afterEach, describe, expect, it } from "vitest";
import { createRpcEmulator, type RpcEmulator } from "../src/testing/emulate/rpc.ts";
import { solanaHistory } from "../src/testing/quotes/solanaHistory.ts";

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

describe("Solana history fake getSignaturesForAddress config", () => {
  it('answers invalid params for a null config or a fractional or negative minContextSlot, and a page for a well-formed config (spec/fees/conversion.md, "Story: Sign only a reserved, inspected, same-wallet send")', async () => {
    const history = solanaHistory(undefined);
    history.script.signatures("project-address", [{ signature: "sig1", slot: 10 }]);
    const ask = async (params: ReadonlyArray<unknown>) => {
      const body = { jsonrpc: "2.0", id: 1, method: "getSignaturesForAddress", params };
      const call = history.decoded(body);
      expect(call).toBeDefined();
      const { response } = await history.answer(JSON.stringify(body), call);
      return (await response.json()) as { readonly result?: ReadonlyArray<{ readonly signature: string }>; readonly error?: { readonly code: number } };
    };
    expect((await ask(["project-address", null])).error?.code).toBe(-32602);
    expect((await ask(["project-address", { minContextSlot: -1 }])).error?.code).toBe(-32602);
    expect((await ask(["project-address", { minContextSlot: 1.5 }])).error?.code).toBe(-32602);
    expect((await ask(["project-address"])).result?.[0]?.signature).toBe("sig1");
    expect((await ask(["project-address", { minContextSlot: 10 }])).result?.[0]?.signature).toBe("sig1");
  });
});
