import { Effect, Layer, Redacted } from "effect";
import { keccak256 } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { Request } from "miniflare";
import { afterEach, describe, expect, it } from "vitest";
import { EvmRpc, evmRpc } from "../src/chain/evm.vibe";
import { outbound } from "../src/http.vibe";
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

describe("cloudflareApi Pages deployments pagination", () => {
  it('pages whole deployments when page and per_page are fractional, so none is skipped between pages (spec/operations/release.md, "Workers publish before the static site, each only when its own release variable is enabled")', async () => {
    const api = cloudflareApi();
    const deployments = "https://api.cloudflare.com/client/v4/accounts/account-test/pages/projects/site/deployments";
    const headers = { authorization: "Bearer <redacted>" };
    for (const branch of ["one", "two", "three"]) {
      const boundary = "----slop-pages-boundary";
      const body = `--${boundary}\r\nContent-Disposition: form-data; name="branch"\r\n\r\n${branch}\r\n--${boundary}\r\nContent-Disposition: form-data; name="manifest"\r\n\r\n{}\r\n--${boundary}--\r\n`;
      expect((await api.handler(new Request(deployments, { method: "POST", headers: { ...headers, "content-type": `multipart/form-data; boundary=${boundary}` }, body }))).status).toBe(200);
    }
    const listed = await api.handler(new Request(`${deployments}?per_page=2.5&page=1.5`, { headers }));
    expect(listed.status).toBe(200);
    const answer = (await listed.json()) as { readonly result: ReadonlyArray<{ readonly deployment_trigger: { readonly metadata: { readonly branch: string } } }>; readonly result_info: { readonly page: number; readonly per_page: number; readonly total_pages: number } };
    expect(answer.result.map((deployment) => deployment.deployment_trigger.metadata.branch)).toEqual(["three", "two"]);
    expect(answer.result_info).toMatchObject({ page: 1, per_page: 2, total_pages: 2 });
  });
});
