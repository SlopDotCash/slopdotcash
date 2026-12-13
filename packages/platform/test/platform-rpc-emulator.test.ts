import { afterEach, describe, expect, it } from "vitest";
import { createRpcEmulator, type RpcEmulator } from "../src/testing/emulate/rpc.ts";
import { createXOAuthEmulator } from "../src/testing/emulate/xOAuth.ts";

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

describe("X OAuth emulator authorize state", () => {
  it('echoes the state exactly as supplied, including an empty one, and omits it only when none was supplied (spec/backend/xConnection.md, "The verified X ID is reserved forever to the first GitHub identity that links it")', async () => {
    const service = (await createXOAuthEmulator()) as unknown as { readonly origin: string; stop(): Promise<void> };
    try {
      const authorize = (extra: string) =>
        fetch(`${service.origin}/i/oauth2/authorize?response_type=code&client_id=client&redirect_uri=${encodeURIComponent("https://example.com/callback")}&code_challenge=challenge&code_challenge_method=S256${extra}`, { redirect: "manual" });
      const empty = await authorize("&state=");
      expect(empty.status).toBe(302);
      const emptyTarget = new URL(empty.headers.get("location") ?? "");
      expect(emptyTarget.searchParams.get("code")).not.toBeNull();
      expect(emptyTarget.searchParams.get("state")).toBe("");
      const absent = await authorize("");
      expect(new URL(absent.headers.get("location") ?? "").searchParams.has("state")).toBe(false);
      const supplied = await authorize("&state=xyz");
      expect(new URL(supplied.headers.get("location") ?? "").searchParams.get("state")).toBe("xyz");
    } finally {
      await service.stop();
    }
  });
});
