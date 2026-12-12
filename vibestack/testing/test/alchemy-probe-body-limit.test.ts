import { describe, expect, it } from "vitest";
import { verifyDeploymentEndpoints } from "../../alchemy.ts";

describe("verifyDeploymentEndpoints probe body limit", () => {
  it("refuses a probe body larger than 16 MiB without retrying", async () => {
    let calls = 0;
    const receipt = await verifyDeploymentEndpoints("https://slop.cash", [{ path: "/health" }], {
      maxAttempts: 3,
      initialDelayMs: 0,
      throwOnFailure: false,
      fetch: () => {
        calls += 1;
        return Promise.resolve(new Response("x".repeat(16 * 1024 * 1024 + 1), { status: 200 }));
      },
    });
    expect(calls).toBe(1);
    expect(receipt.ok).toBe(false);
    expect(receipt.probes[0]?.attempts).toBe(1);
    expect(receipt.probes[0]?.error).toContain("larger than 16777216 bytes");
  });
});
