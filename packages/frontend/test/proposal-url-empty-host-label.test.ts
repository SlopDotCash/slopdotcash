import { expect, it } from "vitest";
import { safeProposalHttpsUrl } from "../src/flows/projects/proposal.ts";

it('accepts an ordinary https proposal link (spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1")', () => {
  expect(safeProposalHttpsUrl("https://example.com/rules")).toBe(true);
  expect(safeProposalHttpsUrl("https://example.com./rules")).toBe(true);
});

it('refuses a proposal link whose host has an empty label (spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1")', () => {
  expect(safeProposalHttpsUrl("https://.example.com/rules")).toBe(false);
  expect(safeProposalHttpsUrl("https://example..com/rules")).toBe(false);
});
