// spec/backend/projects.md, managed manifest identity
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "demo", slug: "demo", name: "Demo Project", headline: "A demo project", description: "A demo project description.", links: {}, repositories: [], reward: { kind: "monthly-pool" } };

it("reads a managed manifest whose links are HTTPS URLs within bounds", () => {
  for (const links of [{ repository: "https://github.com/owner/repo" }, { issues: "https://github.com/owner/repo/issues", x: "https://x.com/demo" }]) expect(Result.isSuccess(decode({ ...base, links }))).toBe(true);
});

it("refuses a managed manifest whose links are not HTTPS URLs within bounds", () => {
  for (const links of [{ repository: "" }, { repository: "http://github.com/owner/repo" }, { repository: "javascript:alert(1)" }, { repository: "https://" }, { repository: "https://example.com/" + "a".repeat(500) }]) expect(Result.isSuccess(decode({ ...base, links }))).toBe(false);
});
