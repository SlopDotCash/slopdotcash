// spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"
import { Effect, Layer, ManagedRuntime } from "effect";
import { describe, expect, it } from "vitest";
import { feedOf } from "../src/screens/payouts/feed.ts";

const citation = 'spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"';

describe("payouts feed superseded run", () => {
  it(`a superseded run cannot publish over its successor (${citation})`, async () => {
    const runtime = ManagedRuntime.make(Layer.empty);
    const runs: Array<(value: string) => Effect.Effect<void>> = [];
    const feed = feedOf(runtime, "test", (publish) =>
      Effect.sync(() => {
        runs.push(publish);
      }).pipe(Effect.andThen(Effect.never)),
    );
    const seen: Array<string | undefined> = [];
    const unsubscribe = feed.subscribe(() => {
      seen.push(feed.shown.value);
    });
    expect(runs).toHaveLength(1);
    Effect.runSync(runs[0]("first"));
    expect(feed.shown.value).toBe("first");
    feed.restart();
    expect(runs).toHaveLength(2);
    Effect.runSync(runs[1]("second"));
    expect(feed.shown.value).toBe("second");
    Effect.runSync(runs[0]("stale"));
    expect(feed.shown.value).toBe("second");
    expect(seen).not.toContain("stale");
    unsubscribe();
    await runtime.dispose();
  });
});
