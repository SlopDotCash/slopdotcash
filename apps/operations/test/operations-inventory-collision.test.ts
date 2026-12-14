// spec/operations/release.md, "Every required check binds the same source and built artifact"
import { expect, test } from "vitest";
import { checkedRecords, collisionKey } from "../src/release/manifest/inventory.vibe";

const bounds = { directories: 10, files: 10, fileBytes: 100, totalBytes: 1000 };
const digest = "a".repeat(64);

test('bundle paths that case-fold to one name collide (spec/operations/release.md, "Every required check binds the same source and built artifact")', () => {
  expect(collisionKey("STRASSE.md")).toBe(collisionKey("stra\u00dfe.md"));
  expect(collisionKey("\u03a3.md")).toBe(collisionKey("\u03c2.md"));
  expect(checkedRecords([
    { path: "STRASSE.md", bytes: 1, sha256: digest },
    { path: "stra\u00dfe.md", bytes: 1, sha256: digest },
  ], bounds, new Set(), "bundle")).toContain("path collision");
  expect(checkedRecords([
    { path: "alpha.md", bytes: 1, sha256: digest },
    { path: "beta.md", bytes: 1, sha256: digest },
  ], bounds, new Set(), "bundle")).toBeUndefined();
});
