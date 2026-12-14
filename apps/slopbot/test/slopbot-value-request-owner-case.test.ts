// spec/slopbot/webhookDelivery.md, "Current registration determines valuation and queue scope"
import { expect, test } from "vitest";
import { sameValue } from "../src/ingress/valueRequest.vibe";

test('a value request naming the owner and repository in another case is the same request (spec/slopbot/webhookDelivery.md, "Current registration determines valuation and queue scope")', () => {
  const value = { installation: 1, repository: 42, owner: "Owner", repo: "Repo", pull: 7 };
  expect(sameValue(value, { ...value, owner: "owner", repo: "repo" })).toBe(true);
  expect(sameValue(value, { ...value, repository: 43, owner: "owner", repo: "repo" })).toBe(false);
  expect(sameValue(value, { ...value, pull: 8 })).toBe(false);
});
