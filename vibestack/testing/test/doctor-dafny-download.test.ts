import { describe, expect, it } from "vitest";
import { installDafny } from "../../doctor.ts";

const CHUNK = new Uint8Array(1024 * 1024).fill(120);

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

describe("installDafny download bound", () => {
  it("refuses an oversize archive at the cap instead of buffering it whole", async () => {
    const { stream, state } = oversizeBody(200);
    const download = (() =>
      Promise.resolve(new Response(stream, { status: 200, headers: { "content-type": "application/zip" } }))) as typeof fetch;
    await expect(installDafny(download)).rejects.toThrow(/exceeds 134217728 bytes/);
    expect(state.cancelled).toBe(true);
    expect(state.pulls).toBeLessThan(200);
  });

  it("still reaches the pinned checksum check for an under-cap body", async () => {
    const download = (() => Promise.resolve(new Response("not-a-zip", { status: 200 }))) as typeof fetch;
    await expect(installDafny(download)).rejects.toThrow(/checksum mismatch/);
  });
});
