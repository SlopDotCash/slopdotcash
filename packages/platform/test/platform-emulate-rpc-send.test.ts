import { Effect, Layer, Redacted } from "effect";
import { keccak256 } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { afterEach, describe, expect, it } from "vitest";
import { EvmRpc, evmRpc } from "../src/chain/evm.vibe";
import { outbound } from "../src/http.vibe";
import { createRpcEmulator, type RpcEmulator } from "../src/testing/emulate/rpc.ts";
import { createSkillRegistryEmulator } from "../src/testing/emulate/skillRegistry.ts";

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

describe("skill registry emulator names (spec/contributor/publication.md, \"Each global skill, its discovery copy, its index entry and llms.txt carry the same digest\") (run275)", () => {
  it("refuses a skill name its own read route cannot name, and serves a name it can", async () => {
    const registry = await createSkillRegistryEmulator();
    try {
      const publish = (name: string) =>
        fetch(`${registry.origin}/api/v1/skills`, {
          method: "POST",
          headers: { authorization: "Bearer test-token", "content-type": "application/json" },
          body: JSON.stringify({
            name,
            description: "A skill",
            repository: "owner/repository",
            sourcePath: "skills/example/SKILL.md",
            revision: "abc123",
            revisionStatus: "approved",
            canonicalUrl: "https://example.org/skill",
            sha256: "0".repeat(64),
            digest: "sha256:example",
            content: "# Example",
          }),
        });
      expect((await publish("My_Skill")).status).toBe(400);
      expect((await publish("__proto__")).status).toBe(400);
      expect((await publish("-")).status).toBe(400);
      expect((await publish("---")).status).toBe(400);
      expect((await publish("-my-skill")).status).toBe(400);
      expect((await publish("my-skill-")).status).toBe(400);
      expect((await publish("a".repeat(65))).status).toBe(400);
      expect((await publish("my-skill")).status).toBe(201);
      const read = await fetch(`${registry.origin}/api/v1/skills/my-skill`);
      expect(read.status).toBe(200);
      expect(((await read.json()) as { readonly name?: string }).name).toBe("my-skill");
    } finally {
      await registry.stop();
    }
  });
});
