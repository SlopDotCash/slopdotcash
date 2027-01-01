import { describe, expect, it } from "vitest";
import { createR2BucketClient } from "../../alchemy.ts";

const CHUNK = new Uint8Array(64 * 1024).fill(120); // "x"

// Finite oversize body served in chunks, counting pulls so a test can prove
// the reader stopped at the cap instead of draining the whole body.
function oversizeBody(totalChunks: number): { readonly stream: ReadableStream<Uint8Array>; readonly state: { pulls: number; cancelled: boolean } } {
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

function s3Client(fetchFn: typeof globalThis.fetch) {
  return createR2BucketClient({
    kind: "s3",
    accountId: "acct-test",
    bucket: "state-bucket",
    accessKeyId: "key-id",
    secretAccessKey: "secret-key",
    fetch: fetchFn,
  });
}

function apiClient(fetchFn: typeof globalThis.fetch) {
  return createR2BucketClient({
    kind: "api",
    accountId: "acct-test",
    bucket: "state-bucket",
    apiToken: "token-test",
    fetch: fetchFn,
  });
}

describe("R2 bounded response reads", () => {
  it("refuses an oversize state object without draining the body", async () => {
    const body = oversizeBody(320); // 20 MiB in 64 KiB chunks, cap is 16 MiB
    const client = s3Client(() => Promise.resolve(new Response(body.stream)));
    await expect(client.read("state.json")).rejects.toThrow(/exceeds 16777216 bytes/);
    expect(body.state.cancelled).toBe(true);
    expect(body.state.pulls).toBeLessThanOrEqual(260);
  });

  it("still reads a legitimate state object and keeps 404 as undefined", async () => {
    const client = s3Client((_url, init) =>
      Promise.resolve(
        String((init as { method?: string } | undefined)?.method) === "GET"
          ? new Response(JSON.stringify({ ok: true }), { headers: { etag: "v1" } })
          : new Response(null, { status: 404 }),
      ),
    );
    await expect(client.read("state.json")).resolves.toEqual({ text: JSON.stringify({ ok: true }), version: "v1" });
    const missing = s3Client(() => Promise.resolve(new Response("nope", { status: 404 })));
    await expect(missing.read("missing.json")).resolves.toBeUndefined();
  });

  it("refuses a declared identity length over the cap before reading, but not a gzip one", async () => {
    const declared = s3Client(() =>
      Promise.resolve(
        new Response(JSON.stringify({ ok: true }), {
          headers: { "content-length": String(64 * 1024 * 1024), "content-encoding": "Identity" },
        }),
      ),
    );
    await expect(declared.read("state.json")).rejects.toThrow(/exceeds 16777216 bytes/);
    const gzipped = s3Client(() =>
      Promise.resolve(
        new Response(JSON.stringify({ ok: true }), {
          headers: { "content-length": String(64 * 1024 * 1024), "content-encoding": "gzip", etag: "v2" },
        }),
      ),
    );
    await expect(gzipped.read("state.json")).resolves.toEqual({ text: JSON.stringify({ ok: true }), version: "v2" });
  });

  it("refuses oversize S3 list XML without draining the body", async () => {
    const body = oversizeBody(320);
    const client = s3Client(() => Promise.resolve(new Response(body.stream)));
    await expect(client.listKeys("")).rejects.toThrow(/R2 S3 list exceeds 16777216 bytes/);
    expect(body.state.cancelled).toBe(true);
    expect(body.state.pulls).toBeLessThanOrEqual(260);
  });

  it("refuses oversize S3 batch-delete XML and still accepts a quiet delete", async () => {
    const body = oversizeBody(320);
    const oversize = s3Client(() => Promise.resolve(new Response(body.stream)));
    await expect(oversize.deleteMany(["a", "b"])).rejects.toThrow(/batch delete exceeds 16777216 bytes/);
    expect(body.state.cancelled).toBe(true);
    const quiet = s3Client(() => Promise.resolve(new Response("<DeleteResult></DeleteResult>")));
    await expect(quiet.deleteMany(["a", "b"])).resolves.toBeUndefined();
  });

  it("refuses an oversize Cloudflare API list page without draining the body", async () => {
    const body = oversizeBody(320);
    const client = apiClient(() => Promise.resolve(new Response(body.stream)));
    await expect(client.listKeys("")).rejects.toThrow(/Cloudflare R2 API list exceeds 16777216 bytes/);
    expect(body.state.cancelled).toBe(true);
    expect(body.state.pulls).toBeLessThanOrEqual(260);
  });
});
