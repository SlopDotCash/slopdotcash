// spec/settlement/prizeSigner.md, "Only the live split signer signs, and never with the identity authority's key"
import { describe, expect, it } from "vitest";
import { prizeSignerEntry } from "../src/workers/prizeSigner.classes.ts";
describe("prize signer journal missing", () => {
  it("a pinned signer with no journal binding stays idle", async () => {
    await expect(prizeSignerEntry.scheduled({} as never, { PAYMENT_DEPLOYMENTS: '[{"network":"base-mainnet"}]' } as never)).resolves.toBeUndefined();
  });
  it("a pinned signer with its journal still runs", async () => {
    let ran = false;
    const env = { PAYMENT_DEPLOYMENTS: '[{"network":"base-mainnet"}]', JOURNAL: { idFromName: () => "id", get: () => ({ scheduledRun: async () => { ran = true; } }) } };
    await prizeSignerEntry.scheduled({} as never, env as never);
    expect(ran).toBe(true);
  });
});
