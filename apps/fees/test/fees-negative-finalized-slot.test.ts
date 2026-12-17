import { describe, expect, it, vi } from "vitest";
import { solanaProbeWorker } from "../src/programs/probeWorker.ts";
describe("negative finalized slot", () => {
  it("a negative finalized slot reads as no slot", async () => {
    const worker = new Function(solanaProbeWorker.replace("export default", "return"))() as { fetch: (r: Request) => Promise<Response> };
    const results: Record<string, unknown> = { getGenesisHash: "x", getSlot: -5, getBlock: null, getAccountInfo: null, getFirstAvailableBlock: 0 };
    vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => Response.json({ jsonrpc: "2.0", id: 1, result: results[JSON.parse(init.body).method] }));
    const response = await worker.fetch(new Request("https://probe.example/probe", { method: "POST", body: JSON.stringify({ candidate: "https://a.helius-rpc.com/" }) }));
    const body = await response.json() as { rows: Array<{ finalizedSlot: number | null }> };
    expect(body.rows[0]?.finalizedSlot).toBeNull();
    vi.unstubAllGlobals();
  });
});
