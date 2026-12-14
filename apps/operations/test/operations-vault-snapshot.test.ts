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

test('a fresh vault snapshot is not hidden by a future-dated duplicate (spec/operations/publicationLock.md, "At most one run of an environment holds the lock")', () => {
  const now = Date.parse("2026-12-14T09:30:00.000Z");
  const expected = { projectId: "demo", network: "base-mainnet", vault: "0xabc" };
  const fresh = { network: "base-mainnet", vault: "0xabc", observedAt: "2026-12-14T09:29:00.000Z" };
  const future = { network: "base-mainnet", vault: "0xabc", observedAt: "2026-12-14T10:30:00.000Z" };
  const response = { projectId: "demo", staleAfterMs: 3_600_000, snapshots: [fresh, future] };
  expect(evaluateVault(expected, response, now).ok).toBe(true);
  const withinSkew = { ...response, snapshots: [fresh, { ...future, observedAt: "2026-12-14T09:32:00.000Z" }] };
  expect(evaluateVault(expected, withinSkew, now).ok).toBe(true);
  const futureOnly = { ...response, snapshots: [future] };
  const futureResult = evaluateVault(expected, futureOnly, now);
  expect(futureResult.ok).toBe(false);
  expect(futureResult.detail).toContain("observed in the future");
});
