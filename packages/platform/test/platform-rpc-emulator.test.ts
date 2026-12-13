import { afterEach, describe, expect, it } from "vitest";
import { createRpcEmulator, type RpcEmulator } from "../src/testing/emulate/rpc.ts";
import { startStandaloneEmulator } from "../src/testing/emulate/serve.ts";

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

describe("standalone emulator double-slash path", () => {
  it('keeps a path starting // on the emulated GitHub origin instead of naming a new host (spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority")', async () => {
    const emulator = await startStandaloneEmulator({ service: "github" });
    try {
      const escaped = await fetch(`${emulator.origin}//evil.example/rate_limit`);
      expect(escaped.status).toBe(404);
      expect(await escaped.text()).not.toContain("evil.example");
      const plain = await fetch(`${emulator.origin}/rate_limit`);
      expect(plain.status).toBe(200);
    } finally {
      await emulator.stop();
    }
  });
});
