// spec/fees/buybackRpc.md, "Operator qualification checks the expected Worker and an independent finalized block"
import { afterEach, describe, expect, it, vi } from "vitest";
import { solanaProbeWorker } from "../src/programs/probeWorker.ts";

const tokenProgram = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const mint82 = Buffer.from(new Uint8Array(82)).toString("base64");

function rpcFetch(accountData: unknown) {
  return vi.fn((_url: unknown, init?: { body?: string }) => {
    const { method } = JSON.parse(init?.body ?? "{}") as { method: string };
    const result =
      method === "getGenesisHash"
        ? "genesis"
        : method === "getSlot"
          ? 123
          : method === "getBlock"
            ? { blockhash: "hash", previousBlockhash: "prev" }
            : method === "getAccountInfo"
              ? { value: { owner: tokenProgram, executable: false, data: accountData } }
              : 0;
    return Promise.resolve(Response.json({ jsonrpc: "2.0", id: 1, result }));
  });
}

async function probe(accountData: unknown) {
  vi.stubGlobal("fetch", rpcFetch(accountData));
  const worker = (await import(
    `data:text/javascript,${encodeURIComponent(solanaProbeWorker)}`
  )) as { default: { fetch: (request: Request) => Promise<Response> } };
  const response = await worker.default.fetch(
    new Request("https://probe.example/probe", {
      method: "POST",
      body: JSON.stringify({ candidate: "https://candidate.helius-rpc.com/" }),
    }),
  );
  expect(response.status).toBe(200);
  return (await response.json()) as {
    rows: ReadonlyArray<{ provider: string; mintVerified: boolean }>;
  };
}

describe("solana probe mint verification", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reports an undecodable mint account as unverified instead of crashing the probe", async () => {
    const answer = await probe(["!!!not-base64!!!", "base64"]);
    expect(answer.rows.map((row) => row.mintVerified)).toEqual([false, false]);
  });

  it("reports a non-string mint account payload as unverified", async () => {
    for (const payload of [12345, null, { bytes: mint82 }]) {
      const answer = await probe([payload, "base64"]);
      expect(answer.rows.map((row) => row.mintVerified)).toEqual([false, false]);
    }
  });

  it("still verifies an 82-byte mint account and refuses other lengths", async () => {
    const verified = await probe([mint82, "base64"]);
    expect(verified.rows.map((row) => row.mintVerified)).toEqual([true, true]);
    const short = await probe([Buffer.from(new Uint8Array(81)).toString("base64"), "base64"]);
    expect(short.rows.map((row) => row.mintVerified)).toEqual([false, false]);
  });
});
