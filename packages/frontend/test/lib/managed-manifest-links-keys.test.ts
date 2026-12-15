// spec/backend/projects.md, managed manifest identity
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "demo", slug: "demo", name: "Demo Project", headline: "A demo project", description: "A demo project description.", repositories: [], reward: { kind: "monthly-pool" } };

it("reads a managed manifest whose link names are published link names", () => {
  for (const links of [{ repository: "https://github.com/owner/repo", issues: "https://github.com/owner/repo/issues", x: "https://x.com/demo" }, { ["a".repeat(40)]: "https://example.com" }]) expect(Result.isSuccess(decode({ ...base, links }))).toBe(true);
});

it("refuses a managed manifest whose link name is not a published link name", () => {
  for (const links of [{ Repository: "https://example.com" }, { "": "https://example.com" }, { "-x": "https://example.com" }, { a_b: "https://example.com" }, { ["a".repeat(41)]: "https://example.com" }, { "1abc": "https://example.com" }]) expect(Result.isSuccess(decode({ ...base, links }))).toBe(false);
});
