import { Effect, Layer, Redacted } from "effect";
import { keccak256 } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { afterEach, describe, expect, it } from "vitest";
import { EvmRpc, evmRpc } from "../src/chain/evm.vibe";
import { outbound } from "../src/http.vibe";
import { Request } from "miniflare";
import { cloudflareApi } from "../src/testing/cloudflare.ts";
import { createRpcEmulator, type RpcEmulator } from "../src/testing/emulate/rpc.ts";

const signer = privateKeyToAccount("0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80");

describe("RPC emulator eth_sendRawTransaction", () => {
  let emulator: RpcEmulator | undefined;

  afterEach(async () => {
    await emulator?.stop();
    emulator = undefined;
  });

  it('answers the keccak-256 hash of the raw bytes, so the platform EVM client\'s broadcast matches the hash recorded before it (spec/fees/submissionFeeSends.md, "A signed send is recorded before broadcast and one send per network is in flight")', async () => {
    const raw = await signer.signTransaction({ chainId: 8453, type: "eip1559", to: "0x00000000000000000000000000000000000000aa", value: 1n, nonce: 0, gas: 21_000n, maxFeePerGas: 2_000_000_000n, maxPriorityFeePerGas: 1_000_000_000n });
    emulator = await createRpcEmulator();
    const layer = Layer.provide(evmRpc({ urls: Redacted.make([`${emulator.origin}/evm/base`]), chainId: 8453n }), outbound);
    const sent = await Effect.runPromise(Effect.provide(Effect.gen(function* () {
      const rpc = yield* EvmRpc;
      return yield* rpc.sendRaw(raw);
    }), layer));
    expect(sent).toBe(keccak256(raw));
    expect(emulator.getState().evm.base.sentTransactions).toEqual([raw]);

    const empty = await fetch(`${emulator.origin}/evm/base`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "eth_sendRawTransaction", params: ["0x"] }),
    });
    expect(((await empty.json()) as { readonly error?: { readonly code: number } }).error?.code).toBe(-32602);
    expect(emulator.getState().evm.base.sentTransactions).toEqual([raw]);
  });
});

describe("cloudflareApi malformed upload fields", () => {
  it('answers a 400 envelope for upload metadata or a Pages manifest that is not JSON, instead of throwing (spec/operations/release.md, "Workers publish before the static site, each only when its own release variable is enabled")', async () => {
    const api = cloudflareApi();
    const form = (fields: ReadonlyArray<readonly [string, string]>) => ({
      headers: { authorization: "Bearer <redacted>", "content-type": "multipart/form-data; boundary=slop-test-boundary" },
      body: [...fields.map(([name, value]) => `--slop-test-boundary\r\ncontent-disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`), "--slop-test-boundary--\r\n"].join(""),
    });
    const uploaded = await api.handler(new Request("https://api.cloudflare.com/client/v4/accounts/account-test/workers/scripts/site", { method: "PUT", ...form([["metadata", "{bad"]]) }));
    expect(uploaded.status).toBe(400);
    expect(((await uploaded.json()) as { readonly success: boolean }).success).toBe(false);
    const deployed = await api.handler(new Request("https://api.cloudflare.com/client/v4/accounts/account-test/pages/projects/site/deployments", { method: "POST", ...form([["branch", "main"], ["manifest", "{bad"]]) }));
    expect(deployed.status).toBe(400);
    expect(((await deployed.json()) as { readonly success: boolean }).success).toBe(false);
  });
});
