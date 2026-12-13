// spec/slopbot/readyLabel.md, "The pilot workflow merges only on Slop's own repository when switched on, into the registered integration branch, and never touches `.github/`"
import { describe, expect, it } from "vitest";
import { parseLabelEventTime, parseReviewSummary } from "../src/ready/autoMergeRules.ts";

const citation =
  'spec/slopbot/readyLabel.md, "The pilot workflow merges only on Slop\'s own repository when switched on, into the registered integration branch, and never touches `.github/`"';

function labelEvent(createdAt: string) {
  return {
    event: "labeled",
    label: { name: "slopbot:ready" },
    actor: { id: 340374191, login: "slopdotcash[bot]", type: "Bot" },
    created_at: createdAt,
  };
}

describe("ready auto-merge event times", () => {
  it(`accepts a real GitHub timestamp for the ready label (${citation})`, () => {
    expect(parseLabelEventTime([labelEvent("2026-11-20T12:00:00Z")])).toEqual({
      ok: true,
      value: { labelledAt: Date.parse("2026-11-20T12:00:00Z"), labelSource: "LabelBySlopbot", forcePushedAfterLabel: false },
    });
  });

  it.each(["2026-02-30T00:00:00Z", "2026-02-29T00:00:00Z", "2026-11-20T24:00:00Z", "2026-11-20T12:00:00", "11/20/2026"])(
    `refuses a label time that names no exact instant: %s (${citation})`,
    (createdAt) => {
      expect(parseLabelEventTime([labelEvent(createdAt)]).ok).toBe(false);
    },
  );

  it(`refuses a review time that names no exact instant (${citation})`, () => {
    const reviews = [
      {
        state: "APPROVED",
        commit_id: "abc123",
        submitted_at: "2026-02-30T00:00:00Z",
        user: { id: 42, login: "reviewer", type: "User" },
      },
    ];
    expect(parseReviewSummary(reviews, "abc123", 7, Date.parse("2026-03-05T00:00:00Z")).ok).toBe(false);
  });
});
