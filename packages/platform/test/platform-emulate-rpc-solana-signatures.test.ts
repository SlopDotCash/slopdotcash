import { base58 } from "@scure/base";
import { Effect, Layer, Redacted } from "effect";
import { afterEach, describe, expect, it } from "vitest";
import { type Signature, type SignaturePage, SolanaRpc, addressOf, solanaRpc } from "../src/chain/solana.vibe";
import { outbound } from "../src/http.vibe";
import { createAtprotoEmulator } from "../src/testing/emulate/atproto.ts";
import { createRpcEmulator, type RpcEmulator } from "../src/testing/emulate/rpc.ts";

const mainnetGenesis = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";

describe("RPC emulator Solana getSignaturesForAddress", () => {
  let emulator: RpcEmulator | undefined;

  afterEach(async () => {
    await emulator?.stop();
    emulator = undefined;
  });

  it('pages newest first by limit, before and until, so the platform Solana client reads each page the settlement scan asks for (spec/settlement/solanaScan.md, "Store one page per invocation and keep the old cursor as the interval boundary")', async () => {
    const project = addressOf(new Uint8Array(32).fill(5));
    if (project === undefined) throw new Error("test address did not encode");
    const signatures = [1, 2, 3, 4, 5].map((n) => base58.encode(new Uint8Array(64).fill(n)) as Signature);
    emulator = await createRpcEmulator();
    emulator.getState().solana["mainnet-beta"].signatures[project] = signatures.map((signature, index) => ({ signature, slot: 500 - index, err: null, blockTime: 1_764_000_000 - index }));
    const layer = Layer.provide(solanaRpc({ urls: Redacted.make([`${emulator.origin}/solana/mainnet-beta`]), genesis: mainnetGenesis }), outbound);
    const read = (page: SignaturePage) => Effect.runPromise(Effect.result(Effect.provide(Effect.gen(function* () {
      const rpc = yield* SolanaRpc;
      return (yield* rpc.signatures(project, page, "finalized")).map((entry) => entry.signature);
    }), layer)));

    expect(await read({ limit: 2 })).toMatchObject({ _tag: "Success", success: signatures.slice(0, 2) });
    expect(await read({ before: signatures[1], limit: 2 })).toMatchObject({ _tag: "Success", success: signatures.slice(2, 4) });
    expect(await read({ before: signatures[0], until: signatures[3], limit: 10 })).toMatchObject({ _tag: "Success", success: signatures.slice(1, 3) });
    expect(await read({ before: signatures[4], limit: 2 })).toMatchObject({ _tag: "Success", success: [] });

    const res = await fetch(`${emulator.origin}/solana/mainnet-beta`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getSignaturesForAddress", params: [project, { limit: 1001 }] }),
    });
    expect(((await res.json()) as { readonly error?: { readonly code: number } }).error?.code).toBe(-32602);
  });
});

describe("atproto emulator token grant types", () => {
  it('refuses an unsupported grant_type without consuming the code, then accepts authorization_code (spec/backend/blueskyReply.md, "An account is found from its handle, and only one whose data server names a single authorization server is signed in")', async () => {
    const service = (await createAtprotoEmulator()) as unknown as { readonly origin: string; stop(): Promise<void> };
    try {
      const dpop = `proof.${Buffer.from(JSON.stringify({ nonce: "auth-nonce-1" })).toString("base64url")}.signature`;
      const token = (body: string) =>
        fetch(`${service.origin}/oauth/token`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", dpop }, body });
      const refused = await token("grant_type=client_credentials&code=code-alice");
      expect(refused.status).toBe(400);
      expect(await refused.json()).toEqual({ error: "unsupported_grant_type" });
      const missing = await token("code=code-alice");
      expect(missing.status).toBe(400);
      const accepted = await token("grant_type=authorization_code&code=code-alice");
      expect(accepted.status).toBe(200);
      expect(((await accepted.json()) as { readonly token_type: string }).token_type).toBe("DPoP");
    } finally {
      await service.stop();
    }
  });
});
