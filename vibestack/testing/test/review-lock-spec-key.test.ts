import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { readReviewLock } from "../../review.ts";

const withLock = (specFile: string) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "review-lock-"));
  fs.mkdirSync(path.join(root, "spec"), { recursive: true });
  fs.writeFileSync(path.join(root, "spec", "lock.json"), JSON.stringify({
    version: 1,
    specs: { [specFile]: { "@document": ["abc"] } },
    contracts: {},
    unproved: {},
  }));
  return root;
};

it("refuses a review-lock spec key that leaves the spec tree", () => {
  expect(() => readReviewLock(withLock("spec/../evil.md"))).toThrow("invalid review records");
  expect(() => readReviewLock(withLock("spec//evil.md"))).toThrow("invalid review records");
  expect(readReviewLock(withLock("spec/nested/ok.md")).specs).toHaveProperty("spec/nested/ok.md");
});
