// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Clock, Duration, Effect, Layer } from "effect";
import { FetchHttpClient } from "effect/http";
import { describe, expect, it } from "vitest";
import { MAX_LEADERBOARD_BYTES, SOURCES } from "../src/release/record/agg.ts";
import { type StoredRecord, runRecordBuild } from "../src/release/record/build.vibe";

const validPrevious: StoredRecord = {
  builtAt: "2026-11-23T08:12:00.000Z",
  sources: { projects: ["feed"], disclosures: [], cycles: [] },
  money: { pools: [], settlements: [] },
  months: [],
  projects: [],
  receipts: { builtAt: "2026-11-23T08:12:00.000Z", items: [], confirmed: [] },
};

const validBytes = new TextEncoder().encode(JSON.stringify(validPrevious));

function urlOf(input: Parameters<typeof fetch>[0]): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

function countedStream(chunks: ReadonlyArray<Uint8Array>, counter: { pulls: number }): ReadableStream<Uint8Array> {
  let index = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      counter.pulls += 1;
      const chunk = chunks[index];
      index += 1;
      if (chunk === undefined) {
        controller.close();
        return;
      }
      controller.enqueue(chunk);
    },
  }, { highWaterMark: 0 });
}

function withTempDir<A>(run: (dir: string) => Promise<A>): Promise<A> {
  const dir = mkdtempSync(join(tmpdir(), "slop-record-http-bounds-"));
  return run(dir).finally(() => {
    rmSync(dir, { recursive: true, force: true });
  });
}

function runBuild(
  fetchImpl: typeof fetch,
  options: Parameters<typeof runRecordBuild>[0],
) {
  const layer = Layer.mergeAll(
    NodeServices.layer,
    Layer.provide(FetchHttpClient.layer, Layer.succeed(FetchHttpClient.Fetch, fetchImpl)),
  );
  return Effect.runPromise(Effect.provide(runRecordBuild(options), layer));
}

describe("record build HTTP transport hardening", () => {
  it("disables redirects and caching on Bearer-authenticated and public reads without reading 3xx bodies", async () => {
    await withTempDir(async (siteDir) => {
      const seen: Array<{ readonly url: string; readonly redirect: string | undefined; readonly cache: string | undefined; readonly auth: string | null }> = [];
      const counter = { pulls: 0 };
      const fetchImpl: typeof fetch = (input, init) => {
        const url = urlOf(input);
        const headers = new Headers(init?.headers);
        seen.push({
          url,
          redirect: init?.redirect,
          cache: init?.cache,
          auth: headers.get("authorization"),
        });
        if (url === SOURCES.registry) {
          return Promise.resolve(new Response(JSON.stringify({ projects: [] }), {
            status: 200,
            headers: { "content-type": "application/json" },
          }));
        }
        return Promise.resolve(new Response(countedStream([validBytes], counter), {
          status: 302,
          headers: { location: "https://attacker.invalid/steal", "content-type": "application/json" },
        }));
      };

      const result = await runBuild(fetchImpl, {
        siteDir,
        enabled: true,
        token: "ghs_secret_record_token",
        previousUrls: ["https://slop.cash/data/record.json"],
        deadlineMs: 5_000,
      });

      expect(result.outcome).toBe("none");
      expect(seen.length).toBeGreaterThanOrEqual(2);
      const githubCall = seen.find((entry) => entry.url.startsWith("https://api.github.com/"));
      expect(githubCall).toBeDefined();
      expect(githubCall?.auth).toBe("Bearer ghs_secret_record_token");
      for (const entry of seen) {
        expect(entry.redirect).toBe("manual");
        expect(entry.cache).toBe("no-store");
      }
      expect(counter.pulls).toBe(0);
    });
  });

  it("refuses malformed and oversized Content-Length headers before reading the response stream", async () => {
    for (const contentLength of ["999999999, 999999999", "-1", "not-a-number", String(MAX_LEADERBOARD_BYTES + 1)]) {
      await withTempDir(async (siteDir) => {
        const counter = { pulls: 0 };
        const fetchImpl: typeof fetch = (input) => {
          const url = urlOf(input);
          if (url === "https://slop.cash/data/record.json") {
            return Promise.resolve(new Response(countedStream([validBytes], counter), {
              status: 200,
              headers: { "content-type": "application/json", "content-length": contentLength },
            }));
          }
          return Promise.resolve(new Response("upstream unavailable", { status: 503 }));
        };

        const result = await runBuild(fetchImpl, {
          siteDir,
          enabled: true,
          previousUrls: ["https://slop.cash/data/record.json"],
          deadlineMs: 5_000,
        });

        expect(result.outcome).toBe("none");
        expect(counter.pulls).toBe(0);
      });
    }
  });

  it("aborts oversized chunked responses once they exceed the byte bound", async () => {
    await withTempDir(async (siteDir) => {
      const counter = { pulls: 0 };
      const oneMiB = new Uint8Array(1024 * 1024);
      oneMiB.fill(0x20);
      const chunks = Array.from({ length: 68 }, () => oneMiB);

      const fetchImpl: typeof fetch = (input) => {
        const url = urlOf(input);
        if (url === "https://slop.cash/data/record.json") {
          return Promise.resolve(new Response(countedStream(chunks, counter), {
            status: 200,
            headers: { "content-type": "application/json" },
          }));
        }
        return Promise.resolve(new Response("upstream unavailable", { status: 503 }));
      };

      const result = await runBuild(fetchImpl, {
        siteDir,
        enabled: true,
        previousUrls: ["https://slop.cash/data/record.json"],
        deadlineMs: 5_000,
      });

      expect(result.outcome).toBe("none");
      expect(counter.pulls).toBeLessThanOrEqual(65);
    });
  });

  it("refuses invalid UTF-8 bytes in JSON responses instead of silently replacing them", async () => {
    await withTempDir(async (siteDir) => {
      const prefix = new TextEncoder().encode(
        '{"builtAt":"2026-11-23T08:12:00.000Z","sources":{"projects":["feed"],"disclosures":[],"cycles":[]},"money":{"pools":[],"settlements":[]},"months":[],"projects":[{"note":"',
      );
      const suffix = new TextEncoder().encode('"}]}');
      const invalidUtf8 = new Uint8Array(prefix.length + 1 + suffix.length);
      invalidUtf8.set(prefix, 0);
      invalidUtf8[prefix.length] = 0xff;
      invalidUtf8.set(suffix, prefix.length + 1);

      const fetchImpl: typeof fetch = (input) => {
        const url = urlOf(input);
        if (url === "https://slop.cash/data/record.json") {
          return Promise.resolve(new Response(invalidUtf8, {
            status: 200,
            headers: { "content-type": "application/json" },
          }));
        }
        return Promise.resolve(new Response("upstream unavailable", { status: 503 }));
      };

      const result = await runBuild(fetchImpl, {
        siteDir,
        enabled: true,
        previousUrls: ["https://slop.cash/data/record.json"],
        deadlineMs: 5_000,
      });

      expect(result.outcome).toBe("none");
    });
  });

  it("enforces the per-request timeout across stalled response body reads and falls back to the next source", async () => {
    await withTempDir(async (siteDir) => {
      const stalledControl: { release?: () => void; started?: () => void } = {};
      const started = new Promise<void>((resolve) => {
        stalledControl.started = resolve;
      });
      const sleepers: Array<() => void> = [];
      const liveClock = Clock.Clock.defaultValue();
      const testClock: Clock.Clock = {
        currentTimeMillisUnsafe: () => liveClock.currentTimeMillisUnsafe(),
        currentTimeMillis: liveClock.currentTimeMillis,
        currentTimeNanosUnsafe: () => liveClock.currentTimeNanosUnsafe(),
        currentTimeNanos: liveClock.currentTimeNanos,
        monotonicTimeNanosUnsafe: () => liveClock.monotonicTimeNanosUnsafe(),
        monotonicTimeNanos: liveClock.monotonicTimeNanos,
        sleep: (duration: Duration.Duration) => {
          const millis = Duration.toMillis(duration);
          if (millis === 30_000) {
            return Effect.callback<void>((resume) => {
              const wake = () => {
                resume(Effect.void);
              };
              sleepers.push(wake);
              return Effect.sync(() => {
                const index = sleepers.indexOf(wake);
                if (index >= 0) sleepers.splice(index, 1);
              });
            });
          }
          return liveClock.sleep(duration);
        },
      };

      const fetchImpl: typeof fetch = (input) => {
        const url = urlOf(input);
        if (url === "https://slop.cash/data/record.json") {
          const stalled = new ReadableStream<Uint8Array>({
            pull(controller) {
              stalledControl.started?.();
              return new Promise<void>((resolve) => {
                stalledControl.release = () => {
                  controller.error(new Error("test cleanup"));
                  resolve();
                };
              });
            },
          });
          return Promise.resolve(new Response(stalled, {
            status: 200,
            headers: { "content-type": "application/json" },
          }));
        }
        if (url === "https://record.slop.cash/data/snapshot.json") {
          return Promise.resolve(new Response(validBytes, {
            status: 200,
            headers: { "content-type": "application/json" },
          }));
        }
        return Promise.resolve(new Response("upstream unavailable", { status: 503 }));
      };

      const layer = Layer.mergeAll(
        NodeServices.layer,
        Layer.succeed(Clock.Clock, testClock),
        Layer.provide(FetchHttpClient.layer, Layer.succeed(FetchHttpClient.Fetch, fetchImpl)),
      );

      const pending = Effect.runPromise(
        Effect.provide(
          runRecordBuild({
            siteDir,
            enabled: true,
            previousUrls: ["https://slop.cash/data/record.json", "https://record.slop.cash/data/snapshot.json"],
            deadlineMs: 5_000,
          }),
          layer,
        ),
      );

      try {
        await started;
        await Effect.runPromise(Effect.sleep(Duration.millis(20)));
        for (const wake of sleepers.splice(0)) wake();
        const settled = await Effect.runPromise(
          Effect.timeoutOrElse(Effect.promise(() => pending), {
            duration: Duration.millis(250),
            orElse: () => Effect.succeed({ outcome: "timed-out" as const }),
          }),
        );
        expect(settled.outcome).toBe("previous");
        if (settled.outcome === "previous") {
          expect(settled.builtAt).toBe(validPrevious.builtAt);
        }
      } finally {
        stalledControl.release?.();
      }
    });
  });
});
