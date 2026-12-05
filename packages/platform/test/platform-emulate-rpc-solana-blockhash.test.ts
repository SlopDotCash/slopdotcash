import { Effect, Layer, Redacted } from "effect";
import { afterEach, describe, expect, it } from "vitest";
import { SolanaRpc, solanaRpc } from "../src/chain/solana.vibe";
import { outbound } from "../src/http.vibe";
import { createRpcEmulator, type RpcEmulator } from "../src/testing/emulate/rpc.ts";

const mainnetGenesis = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";

describe("RPC emulator Solana blockhash validity", () => {
  let emulator: RpcEmulator | undefined;

  afterEach(async () => {
    await emulator?.stop();
    emulator = undefined;
  });

  it('answers isBlockhashValid, getFirstAvailableBlock and getBlockHeight as the expiry proof and Solana recovery read them (spec/fees/conversion.md, "An unknown send is rebroadcast unchanged; only proven expiry retires it"; spec/settlement/directBounty.md, "A recovered request changes only an unpaid leg after exact retirement")', async () => {
    emulator = await createRpcEmulator();
    const cluster = emulator.getState().solana["mainnet-beta"];
    const layer = Layer.provide(solanaRpc({ urls: Redacted.make([`${emulator.origin}/solana/mainnet-beta`]), genesis: mainnetGenesis }), outbound);
    const read = await Effect.runPromise(Effect.result(Effect.provide(Effect.gen(function* () {
      const rpc = yield* SolanaRpc;
      const latest = yield* rpc.blockhash("finalized");
      const fresh = { valid: yield* rpc.blockhashValid(latest.blockhash, "finalized"), firstAvailableBlock: yield* rpc.firstAvailableBlock(), blockHeight: yield* rpc.blockHeight("finalized") };
      cluster.slot = 100_151;
      cluster.blockhash = "J3MqxoDSh3jxz2JahFKJbexXB6NDqj1gUVuU2EM58jSr";
      cluster.firstAvailableBlock = 90_000;
      const stale = { valid: yield* rpc.blockhashValid(latest.blockhash, "finalized", 100_000), firstAvailableBlock: yield* rpc.firstAvailableBlock(), blockHeight: yield* rpc.blockHeight("finalized") };
      return { fresh, stale, slot: yield* rpc.slot("finalized") };
    }), layer)));

    expect(read).toMatchObject({
      _tag: "Success",
      success: {
        fresh: { valid: { slot: 100_000, value: true }, firstAvailableBlock: 0, blockHeight: 100_000 },
        stale: { valid: { slot: 100_151, value: false }, firstAvailableBlock: 90_000, blockHeight: 100_151 },
        slot: 100_151,
      },
    });
  });
});
