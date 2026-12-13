import { Effect, Layer, Redacted } from "effect";
import { afterEach, describe, expect, it } from "vitest";
import { SolanaRpc, solanaRpc } from "../src/chain/solana.vibe";
import { outbound } from "../src/http.vibe";
import { createAtprotoEmulator } from "../src/testing/emulate/atproto.ts";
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
      cluster.slot = 100_010;
      cluster.blockhash = "J3MqxoDSh3jxz2JahFKJbexXB6NDqj1gUVuU2EM58jSr";
      const rotated = { valid: yield* rpc.blockhashValid(latest.blockhash, "finalized", 100_000), latest: yield* rpc.blockhash("finalized"), blockHeight: yield* rpc.blockHeight("finalized") };
      cluster.slot = 100_151;
      cluster.firstAvailableBlock = 90_000;
      const stale = { valid: yield* rpc.blockhashValid(latest.blockhash, "finalized", 100_000), current: yield* rpc.blockhashValid(rotated.latest.blockhash, "finalized", 100_000), firstAvailableBlock: yield* rpc.firstAvailableBlock(), blockHeight: yield* rpc.blockHeight("finalized") };
      return { fresh, rotated, stale, slot: yield* rpc.slot("finalized") };
    }), layer)));

    expect(read).toMatchObject({
      _tag: "Success",
      success: {
        fresh: { valid: { slot: 100_000, value: true }, firstAvailableBlock: 0, blockHeight: 100_000 },
        rotated: { valid: { slot: 100_010, value: true }, latest: { blockhash: "J3MqxoDSh3jxz2JahFKJbexXB6NDqj1gUVuU2EM58jSr", lastValidBlockHeight: 100_160 }, blockHeight: 100_010 },
        stale: { valid: { slot: 100_151, value: false }, current: { slot: 100_151, value: true }, firstAvailableBlock: 90_000, blockHeight: 100_151 },
        slot: 100_151,
      },
    });
  });
});

describe("atproto emulator handle case", () => {
  it('finds a profile and an author feed by an upper-case handle, as resolveHandle already does (spec/backend/blueskyReply.md, "An account is found from its handle, and only one whose data server names a single authorization server is signed in")', async () => {
    const service = (await createAtprotoEmulator()) as unknown as { readonly origin: string; stop(): Promise<void> };
    try {
      const profile = await fetch(`${service.origin}/xrpc/app.bsky.actor.getProfile?actor=${encodeURIComponent("ALICE.BSKY.SOCIAL")}`);
      expect(profile.status).toBe(200);
      expect(((await profile.json()) as { readonly handle: string }).handle).toBe("alice.bsky.social");
      const feed = await fetch(`${service.origin}/xrpc/app.bsky.feed.getAuthorFeed?actor=${encodeURIComponent("CHARTER.SLOP.CASH")}`);
      expect(feed.status).toBe(200);
      const uris = ((await feed.json()) as { readonly feed: ReadonlyArray<{ readonly post: { readonly uri: string } }> }).feed.map((entry) => entry.post.uri);
      expect(uris).toContain("at://did:plc:ebk3b5xh4mm67i7uyrrzg27t/app.bsky.feed.post/3kpost1");
    } finally {
      await service.stop();
    }
  });
});
