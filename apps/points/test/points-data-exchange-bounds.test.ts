// spec/points/retainedFreshness.md, "A generation goes live only from the operator key, complete, and not older than the live data"; spec/points/recovery.md, "Recover an already published payout-recognition suffix"
import { Cause, Effect, Exit, Layer, Redacted } from "effect";
import { FetchHttpClient } from "effect/http";
import { describe, expect, it } from "vitest";
import { DataPublishRefused, authenticatedPointsIndex } from "../src/programs/data.vibe";
import { dataFormat, maxManifestBytes } from "../src/publication/liveDataFormat.vibe";

const citation = 'spec/points/retainedFreshness.md, "A generation goes live only from the operator key, complete, and not older than the live data"; spec/points/recovery.md, "Recover an already published payout-recognition suffix"';
const pointsSha = "a".repeat(64);
const extraSha = "b".repeat(64);
const token = Redacted.make("operator-secret-token-for-data-exchange-test-0123456789");

const validManifest = JSON.stringify({
  format: dataFormat,
  leaderboardGeneratedAt: "2026-12-01T00:00:00.000Z",
  profilesGeneratedAt: "2026-12-01T00:00:00.000Z",
  files: [{ path: "/data/points.json", size: 128, sha256: pointsSha }],
});

function trackedStream(chunks: ReadonlyArray<Uint8Array>) {
  let index = 0;
  let pulls = 0;
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        pulls += 1;
        const next = chunks[index];
        index += 1;
        if (next === undefined) {
          controller.close();
          return;
        }
        controller.enqueue(next);
      },
      cancel() {
        cancelled = true;
      },
    },
    { highWaterMark: 0 },
  );
  return { stream, stats: () => ({ pulls, cancelled }) };
}

async function runRead(respond: (input: string | URL | Request, init?: RequestInit) => Response) {
  let calls = 0;
  let capturedInit: RequestInit | undefined;
  const mockFetch = ((input: string | URL | Request, init?: RequestInit) => {
    calls += 1;
    capturedInit = init;
    return Promise.resolve(respond(input, init));
  }) as typeof globalThis.fetch;

  const layer = FetchHttpClient.layer.pipe(Layer.provide(Layer.succeed(FetchHttpClient.Fetch, mockFetch)));
  const exit = await Effect.runPromise(Effect.exit(Effect.provide(authenticatedPointsIndex(token), layer)));
  if (Exit.isSuccess(exit)) {
    return { ok: true as const, value: exit.value, calls, init: capturedInit };
  }
  const failure = Cause.squash(exit.cause);
  return {
    ok: false as const,
    tag: failure instanceof DataPublishRefused ? failure._tag : String(failure),
    message: failure instanceof DataPublishRefused ? failure.message : String(failure),
    calls,
    init: capturedInit,
  };
}

describe("programs/data exchange hardening", () => {
  it(`disables redirects and caching on operator Bearer requests and refuses 3xx without reading body (${citation})`, async () => {
    const body = trackedStream([new TextEncoder().encode("redirected")]);
    const result = await runRead(
      () =>
        new Response(body.stream, {
          status: 302,
          headers: { location: "https://evil.example/steal" },
        }),
    );
    expect(result.init?.redirect).toBe("manual");
    expect(result.init?.cache).toBe("no-store");
    expect(result.ok).toBe(false);
    expect(result.calls).toBe(1);
    expect(body.stats().pulls).toBe(0);
  });

  it(`fails closed before reading when Content-Length is malformed or exceeds maxManifestBytes (${citation})`, async () => {
    for (const badHeader of ["999999999, 999999999", "-1", "not-a-number", String(maxManifestBytes + 1)]) {
      const body = trackedStream([new TextEncoder().encode(validManifest)]);
      const result = await runRead(
        () =>
          new Response(body.stream, {
            status: 200,
            headers: { "content-type": "application/json", "content-length": badHeader },
          }),
      );
      expect(result.ok).toBe(false);
      expect(result.calls).toBe(1);
      expect(body.stats().pulls).toBe(0);
    }
  });

  it(`stops streaming and fails closed when a chunked response exceeds maxManifestBytes instead of silently truncating (${citation})`, async () => {
    const encoder = new TextEncoder();
    const padChunk = new Uint8Array(256 * 1024).fill(0x20);
    const body = trackedStream([
      encoder.encode(validManifest),
      padChunk,
      padChunk,
      padChunk,
      padChunk,
      padChunk,
      padChunk,
      padChunk,
    ]);
    const result = await runRead(
      () =>
        new Response(body.stream, {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );
    expect(result.ok).toBe(false);
    expect(result.calls).toBe(1);
    expect(body.stats().cancelled).toBe(true);
    expect(body.stats().pulls).toBeLessThan(8);
  });

  it(`fails closed on invalid UTF-8 bytes in a 200 live manifest instead of silently replacing them (${citation})`, async () => {
    const encoder = new TextEncoder();
    const prefix = encoder.encode(
      `{"format":"${dataFormat}","leaderboardGeneratedAt":"2026-12-01T00:00:00.000Z","profilesGeneratedAt":"2026-12-01T00:00:00.000Z","files":[{"path":"/data/points.json","size":128,"sha256":"${pointsSha}"},{"path":"/data/`,
    );
    const suffix = encoder.encode(`","size":1,"sha256":"${extraSha}"}]}`);
    const invalidBytes = new Uint8Array(prefix.length + 1 + suffix.length);
    invalidBytes.set(prefix, 0);
    invalidBytes[prefix.length] = 0xff;
    invalidBytes.set(suffix, prefix.length + 1);
    const result = await runRead(
      () =>
        new Response(invalidBytes, {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );
    expect(result.ok).toBe(false);
    expect(result.calls).toBe(1);
  });

  it(`returns the verified points index digest for a valid bounded UTF-8 manifest (${citation})`, async () => {
    const result = await runRead(
      () =>
        new Response(validManifest, {
          status: 200,
          headers: { "content-type": "application/json", "content-length": String(Buffer.byteLength(validManifest)) },
        }),
    );
    expect(result.ok).toBe(true);
    expect(result.ok ? result.value : "").toBe(pointsSha);
    expect(result.calls).toBe(1);
    expect(result.init?.redirect).toBe("manual");
    expect(result.init?.cache).toBe("no-store");
  });
});
