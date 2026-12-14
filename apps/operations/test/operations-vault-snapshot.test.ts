// spec/operations/publicationLock.md, "At most one run of an environment holds the lock, and health jobs never take it"
import { expect, test } from "vitest";
import { evaluateVault } from "../src/watch/registry.vibe";

test('a fresh vault snapshot is not hidden by an older duplicate (spec/operations/publicationLock.md, "At most one run of an environment holds the lock")', () => {
  const now = Date.parse("2026-12-14T00:00:00.000Z");
  const expected = { projectId: "demo", network: "base-mainnet", vault: "0xabc" };
  const response = {
    projectId: "demo",
    staleAfterMs: 3_600_000,
    snapshots: [
      { network: "base-mainnet", vault: "0xABC", observedAt: "2026-12-13T20:00:00.000Z" },
      { network: "base-mainnet", vault: "0xabc", observedAt: "2026-12-13T23:30:00.000Z" },
    ],
  };
  expect(evaluateVault(expected, response, now).ok).toBe(true);
  const staleOnly = { ...response, snapshots: [response.snapshots[0]] };
  expect(evaluateVault(expected, staleOnly, now).ok).toBe(false);
});
