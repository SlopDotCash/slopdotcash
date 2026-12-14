// spec/points/reviewedHistory.md, "An owner recipient correction redistributes an unchanged October pool by the reviewed weights"
import { expect, test } from "vitest";
import { matchesNativeRecipient } from "../src/corrections/reviewed/nativeRecipient.vibe";

test('a native recipient whose login changed only in case still matches its proof (spec/points/reviewedHistory.md, "An owner recipient correction redistributes an unchanged October pool by the reviewed weights")', () => {
  const digest = "a".repeat(64);
  const correction = { sourceId: "s1", workUnitId: "w1", recipients: [{ actor: { id: "U_1", login: "Alice" }, githubId: "1", weight: "3" }], evidenceSha256: digest, evidence: "e", expectedAfter: [], claimIds: ["c1"], expectedPredecessors: [] };
  const proof = { sourceSha256: digest, claimIds: ["c1"], recipients: [{ actor: { id: "U_1", login: "alice" }, weight: "3" }] };
  expect(matchesNativeRecipient(correction, digest, proof)).toBe(true);
  expect(matchesNativeRecipient(correction, digest, { ...proof, recipients: [{ actor: { id: "U_2", login: "alice" }, weight: "3" }] })).toBe(false);
});
