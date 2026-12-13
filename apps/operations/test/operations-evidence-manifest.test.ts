import { Schema } from "effect";
import { expect, it } from "vitest";
import { EvidenceManifest } from "../src/release/evidence/records.schema.vibe";

const artifactOf = (name: string) => ({ name, bytes: 12, sha256: "a".repeat(64) });
const manifestOf = (artifacts: ReadonlyArray<unknown>) => ({
  schemaVersion: 1,
  capturedAt: "2026-12-01T00:00:00.000Z",
  environment: "production",
  sourceSha: "b".repeat(40),
  artifacts,
});

it(`reads an evidence manifest binding each artifact once (spec/operations/release.md, "Served bytes are verified against the deployment's own source")`, () => {
  expect(Schema.is(EvidenceManifest)(manifestOf([artifactOf("deploy.log"), artifactOf("site-verification.json")]))).toBe(true);
});

it(`refuses an evidence manifest binding one artifact twice (spec/operations/release.md, "Served bytes are verified against the deployment's own source")`, () => {
  expect(Schema.is(EvidenceManifest)(manifestOf([artifactOf("deploy.log"), artifactOf("deploy.log")]))).toBe(false);
  expect(Schema.is(EvidenceManifest)(manifestOf([artifactOf("site-verification.json"), artifactOf("site-verification.json")]))).toBe(false);
});
