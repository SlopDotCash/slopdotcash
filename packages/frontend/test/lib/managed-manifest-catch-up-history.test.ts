// spec/backend/projects.md, managed manifest identity
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "demo", slug: "demo", name: "Demo Project", headline: "A demo project", description: "A demo project description.", links: {}, repositories: [], reward: { kind: "monthly-pool" } };

it("reads a managed manifest whose catch-up history is nonempty and chronological", () => {
  for (const catchUpHistory of [[{ startedAt: "2026-12-01T00:00:00.000Z" }], [{ startedAt: "2026-12-01T00:00:00.000Z" }, { startedAt: "2026-12-08T00:00:00.000Z" }]])
    expect(Result.isSuccess(decode({ ...base, slopbot: { catchUpHistory } }))).toBe(true);
});

it("refuses a managed manifest whose catch-up history is empty or out of order", () => {
  const bad = [[], [{ startedAt: "2026-12-08T00:00:00.000Z" }, { startedAt: "2026-12-01T00:00:00.000Z" }],
    [{ startedAt: "2026-12-01T00:00:00.000Z" }, { startedAt: "2026-12-01T00:00:00.000Z" }]];
  for (const catchUpHistory of bad) expect(Result.isSuccess(decode({ ...base, slopbot: { catchUpHistory } }))).toBe(false);
});
