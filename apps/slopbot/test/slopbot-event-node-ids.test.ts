// spec/slopbot/eventLog.md, "A verified delivery for a public repository is recorded once, whatever its registration, and a failed record never changes the webhook's answer"
import { expect, test } from "vitest";
import { eventRecord } from "../src/events/log.vibe";

test('the same carrier node id twice is recorded once in the event log (spec/slopbot/eventLog.md, "A verified delivery for a public repository is recorded once")', () => {
  const record = eventRecord("pull_request", "delivery-1", {
    repository: { full_name: "SlopDotCash/slopdotcash", node_id: "R_1", private: false },
    pull_request: { number: 7, node_id: "PR_7" },
    issue: { number: 7, node_id: "PR_7" },
    review: { node_id: "PRR_1" },
    comment: { node_id: "PRR_1" },
  }, true);
  expect(record?.nodeIds).toEqual(["PR_7", "PRR_1"]);
  expect(record?.itemNumber).toBe(7);
});
