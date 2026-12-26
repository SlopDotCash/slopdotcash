import { base58 } from "@scure/base";
import { Effect, Layer, Redacted } from "effect";
import { afterEach, describe, expect, it } from "vitest";
import { type Signature, type SignaturePage, SolanaRpc, addressOf, solanaRpc } from "../src/chain/solana.vibe";
import { outbound } from "../src/http.vibe";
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

    emulator.getState().solana["mainnet-beta"].signatures[project] = [
      { signature: signatures[0], slot: 498, err: null, blockTime: 1_764_000_000 },
      { signature: signatures[1], slot: 500, err: null, blockTime: 1_764_000_002 },
    ];
    expect((await read({ limit: 2 }))._tag).toBe("Failure");
    emulator.getState().solana["mainnet-beta"].signatures[project] = [
      { signature: signatures[0], slot: 500, err: null, blockTime: 1_764_000_002 },
      { signature: signatures[0], slot: 499, err: null, blockTime: 1_764_000_001 },
    ];
    expect((await read({ limit: 2 }))._tag).toBe("Failure");

    const res = await fetch(`${emulator.origin}/solana/mainnet-beta`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getSignaturesForAddress", params: [project, { limit: 1001 }] }),
    });
    expect(((await res.json()) as { readonly error?: { readonly code: number } }).error?.code).toBe(-32602);
  });
});
