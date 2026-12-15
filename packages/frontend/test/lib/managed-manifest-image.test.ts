// spec/backend/projects.md, managed manifest identity
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "demo", slug: "demo", name: "Demo Project", headline: "A demo project", description: "A demo project description.", links: {}, repositories: [], reward: { kind: "monthly-pool" } };

it("reads a managed manifest whose image is a small WebP or JPEG data URL", () => {
  for (const image of ["data:image/webp;base64,UklGRg==", "data:image/jpeg;base64,/9j/2Q=="]) expect(Result.isSuccess(decode({ ...base, image }))).toBe(true);
});

it("refuses a managed manifest whose image is not a small WebP or JPEG data URL", () => {
  for (const image of ["", "https://example.com/logo.png", "data:image/png;base64,iVBORw==", "data:image/webp;base64,", "data:image/webp;base64," + "A".repeat(16384)]) expect(Result.isSuccess(decode({ ...base, image }))).toBe(false);
});
