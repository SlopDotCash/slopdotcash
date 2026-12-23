import { afterEach, describe, expect, test, vi } from "vitest";
import { readText } from "../src/commands/publicRead.ts";

describe("publicRead byte limit enforcement", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("rejects multibyte UTF-8 payloads whose byte length exceeds maxBytes despite fewer UTF-16 code units", async () => {
    const body = JSON.stringify({ pad: "é".repeat(60) });
    expect(body.length).toBeLessThan(100);
    expect(new TextEncoder().encode(body).byteLength).toBeGreaterThan(100);
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(body, { status: 200 }))));
    await expect(readText("https://slop.cash", "/test.json", 100)).rejects.toThrow("/test.json is larger than 100 bytes");
  });

  test("aborts streaming responses as soon as received bytes exceed maxBytes", async () => {
    let chunksPulled = 0;
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        chunksPulled += 1;
        if (chunksPulled <= 10) controller.enqueue(new Uint8Array(40).fill(97));
        else controller.close();
      },
      cancel() {
        cancelled = true;
      },
    });
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(stream, { status: 200 }))));
    await expect(readText("https://slop.cash", "/stream.ndjson", 100)).rejects.toThrow("/stream.ndjson is larger than 100 bytes");
    expect(chunksPulled).toBeLessThan(10);
    expect(cancelled).toBe(true);
  });

  test("refuses uncompressed responses whose declared Content-Length exceeds maxBytes before reading body", async () => {
    let bodyRead = false;
    const stream = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          bodyRead = true;
          controller.enqueue(new Uint8Array(200).fill(97));
          controller.close();
        },
      },
      { highWaterMark: 0 },
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(new Response(stream, { status: 200, headers: { "content-length": "200" } }))),
    );
    await expect(readText("https://slop.cash", "/declared.json", 100)).rejects.toThrow("/declared.json is larger than 100 bytes");
    expect(bodyRead).toBe(false);
  });

  test("accepts UTF-8 responses at the exact maxBytes boundary", async () => {
    const body = JSON.stringify({ ok: true, label: "café" });
    const exactBytes = new TextEncoder().encode(body).byteLength;
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(body, { status: 200 }))));
    await expect(readText("https://slop.cash", "/ok.json", exactBytes)).resolves.toBe(body);
  });

  test("stops a streaming response that answers with endless empty chunks", async () => {
    let chunksPulled = 0;
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        chunksPulled += 1;
        controller.enqueue(new Uint8Array(0));
      },
      cancel() {
        cancelled = true;
      },
    });
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(stream, { status: 200 }))));
    await expect(readText("https://slop.cash", "/empty.ndjson", 100)).rejects.toThrow(
      "/empty.ndjson answered with too many empty chunks",
    );
    expect(chunksPulled).toBeLessThan(1100);
    expect(cancelled).toBe(true);
  });

  test("accepts more than 1024 empty chunks interleaved with data", async () => {
    const chunks: Uint8Array[] = [];
    for (let i = 0; i < 1100; i += 1) {
      chunks.push(new Uint8Array(0));
      chunks.push(new Uint8Array([97]));
    }
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        const next = chunks.shift();
        if (next === undefined) controller.close();
        else controller.enqueue(next);
      },
    });
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(stream, { status: 200 }))));
    await expect(readText("https://slop.cash", "/interleaved.ndjson", 2000)).resolves.toBe("a".repeat(1100));
  });
});
