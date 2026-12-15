// spec/backend/projects.md, managed manifest identity
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "demo", slug: "demo", name: "Demo Project", headline: "A demo project", description: "A demo project description.", links: {}, repositories: [], reward: { kind: "monthly-pool" } };
const good = { enabled: true, approvals: 1, maxChangedLines: 400, maxChangedFiles: 20, protectedPaths: ["deploy/**"] };

it("reads a managed manifest whose ready-label settings are within bounds", () => {
  for (const readyLabel of [good, { ...good, enabled: false, approvals: 10, maxChangedLines: 5000, maxChangedFiles: 300, protectedPaths: [] }])
    expect(Result.isSuccess(decode({ ...base, slopbot: { readyLabel } }))).toBe(true);
});

it("refuses a managed manifest whose ready-label settings are out of bounds", () => {
  const bad = ["yes", 42, null, { ...good, enabled: "true" }, { ...good, approvals: 0 }, { ...good, approvals: 11 }, { ...good, approvals: 1.5 },
    { ...good, maxChangedLines: 5001 }, { ...good, maxChangedFiles: 301 }, { ...good, protectedPaths: ["deploy/**", "deploy/**"] },
    { ...good, protectedPaths: ["/etc/passwd"] }, { ...good, protectedPaths: ["../secret"] }, { ...good, protectedPaths: ["a//b"] },
    { ...good, protectedPaths: ["a/***"] }, { enabled: true, approvals: 1 }];
  for (const readyLabel of bad) expect(Result.isSuccess(decode({ ...base, slopbot: { readyLabel } }))).toBe(false);
});
