import { describe, expect, it } from "vitest";
import { verifyDeploymentEndpoints } from "../../alchemy.ts";

const CHUNK = new Uint8Array(64 * 1024).fill(120);

function oversizeBody(totalChunks: number): {
  readonly stream: ReadableStream<Uint8Array>;
  readonly state: { pulls: number; cancelled: boolean };
} {
  const state = { pulls: 0, cancelled: false };
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      state.pulls += 1;
      if (state.pulls > totalChunks) controller.close();
      else controller.enqueue(CHUNK);
    },
    cancel() {
      state.cancelled = true;
    },
  });
  return { stream, state };
}

describe("verifyDeploymentEndpoints probe body bound", () => {
  it("treats an oversize probe body as a mismatch without draining it", async () => {
    const { stream, state } = oversizeBody(64);
    const receipt = await verifyDeploymentEndpoints("https://example.test", [{ path: "/health" }], {
      maxAttempts: 3,
      initialDelayMs: 0,
      throwOnFailure: false,
      fetch: (() =>
        Promise.resolve(
          new Response(stream, { status: 200, headers: { "content-type": "application/json" } }),
        )) as typeof fetch,
    });
    expect(receipt.ok).toBe(false);
    expect(receipt.probes[0]?.status).toBe(200);
    expect(receipt.probes[0]?.attempts).toBe(1);
    expect(receipt.probes[0]?.error).toMatch(/response body exceeds 1048576 bytes/);
    expect(state.cancelled).toBe(true);
    expect(state.pulls).toBeLessThan(64);
  });

  it("still validates a small JSON probe body with a commit SHA", async () => {
    const receipt = await verifyDeploymentEndpoints("https://example.test", [{ path: "/health" }], {
      maxAttempts: 1,
      commitSha: "abcdef1234567",
      fetch: (() =>
        Promise.resolve(
          new Response(JSON.stringify({ commitSha: "abcdef1234567" }), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
        )) as typeof fetch,
    });
    expect(receipt.ok).toBe(true);
  });

  it("keeps cancelling HEAD probe bodies without reading them", async () => {
    const { stream, state } = oversizeBody(64);
    const receipt = await verifyDeploymentEndpoints(
      "https://example.test",
      [{ path: "/health", method: "HEAD" }],
      {
        maxAttempts: 1,
        fetch: (() => Promise.resolve(new Response(stream, { status: 200 }))) as typeof fetch,
      },
    );
    expect(receipt.ok).toBe(true);
    expect(state.cancelled).toBe(true);
  });
});
