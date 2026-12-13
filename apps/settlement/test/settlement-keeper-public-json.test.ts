// spec/settlement/keeperScan.md, "A deployment progresses through preflight, authority, gas, scanning and local state checks"
import { Cause, Effect, Exit, Layer } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import { describe, expect, it } from "vitest";
import { KeeperRefused, publicJson } from "../src/keeper/registry.vibe";

const citation = 'spec/settlement/keeperScan.md, "A deployment progresses through preflight, authority, gas, scanning and local state checks"';
const targetUrl = "https://api.slop.cash/api/v1/projects";
const origin = "https://slop.cash";
const unavailable = () => new KeeperRefused({ message: "Public registry unavailable" });

function streamingReply(chunks: ReadonlyArray<Uint8Array>, headers: Readonly<Record<string, string>>) {
  let pulls = 0;
  let cancelled = false;
  let index = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      pulls += 1;
      const next = chunks[index];
      index += 1;
      if (next === undefined) controller.close();
      else controller.enqueue(next);
    },
    cancel() {
      cancelled = true;
    },
  }, { highWaterMark: 0 });
  const client = Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request) =>
      Effect.succeed(HttpClientResponse.fromWeb(request, new Response(body, { status: 200, headers }))),
    ),
  );
  return { client, stats: () => ({ pulls, cancelled }) };
}

async function runPublicJson(client: Layer.Layer<HttpClient.HttpClient>) {
  const outcome = await Effect.runPromise(Effect.exit(Effect.provide(publicJson(targetUrl, origin, unavailable), client)));
  if (Exit.isSuccess(outcome)) return { ok: true as const, value: outcome.value };
  const failure = Cause.squash(outcome.cause);
  return {
    ok: false as const,
    tag: failure instanceof KeeperRefused ? failure._tag : String(failure),
    message: failure instanceof KeeperRefused ? failure.message : String(failure),
  };
}

describe("keeper publicJson bounded reads", () => {
  it(`refuses malformed or oversized Content-Length before pulling the response body (${citation})`, async () => {
    const payload = new TextEncoder().encode('{"projects":[]}');
    const badLengths = [
      "999999999, 999999999",
      "-1",
      "1e3",
      "not-a-number",
      "",
      String(16 * 1024 * 1024 + 1),
    ];
    for (const header of badLengths) {
      const reply = streamingReply([payload], { "content-type": "application/json", "content-length": header });
      const result = await runPublicJson(reply.client);
      expect(result).toEqual({ ok: false, tag: "KeeperRefused", message: "Public registry unavailable" });
      expect(reply.stats().pulls).toBe(0);
    }
  });

  it(`stops streaming an oversized chunked response without buffering the remaining chunks (${citation})`, async () => {
    const oneMiB = new Uint8Array(1024 * 1024).fill(0x20);
    const chunks = Array.from({ length: 24 }, () => oneMiB);
    const reply = streamingReply(chunks, { "content-type": "application/json" });
    const result = await runPublicJson(reply.client);
    const stats = reply.stats();
    expect(result).toEqual({ ok: false, tag: "KeeperRefused", message: "Public registry unavailable" });
    expect(stats.pulls).toBeLessThan(chunks.length);
    expect(stats.cancelled).toBe(true);
  });

  it(`decodes valid JSON with a canonical or omitted Content-Length and returns null on 404 (${citation})`, async () => {
    const payload = new TextEncoder().encode('{"projects":["slop"]}');
    const withLength = streamingReply([payload], {
      "content-type": "application/json",
      "content-length": String(payload.byteLength),
    });
    const withoutLength = streamingReply([payload], { "content-type": "application/json" });
    const missing = Layer.succeed(
      HttpClient.HttpClient,
      HttpClient.make((request) =>
        Effect.succeed(HttpClientResponse.fromWeb(request, new Response("missing", { status: 404 }))),
      ),
    );
    expect(await runPublicJson(withLength.client)).toEqual({ ok: true, value: { projects: ["slop"] } });
    expect(await runPublicJson(withoutLength.client)).toEqual({ ok: true, value: { projects: ["slop"] } });
    expect(await runPublicJson(missing)).toEqual({ ok: true, value: null });
  });
});
