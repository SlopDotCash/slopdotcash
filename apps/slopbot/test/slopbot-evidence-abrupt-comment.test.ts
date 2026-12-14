import { describe, expect, it } from "vitest";
import { hasSlopParticipationFooter } from "../src/review/evidence.ts";

describe("evidence visibility after abruptly closed HTML comments", () => {
  it("keeps the participation footer visible after an abrupt empty comment", () => {
    expect(hasSlopParticipationFooter("<!-->\nMade via @slopdotcash")).toBe(true);
    expect(hasSlopParticipationFooter("<!--->\nMade via @slopdotcash")).toBe(true);
  });

  it("keeps the participation footer visible after an incorrectly closed comment", () => {
    expect(hasSlopParticipationFooter("<!-- note --!>\nMade via @slopdotcash")).toBe(true);
  });

  it("still hides the footer inside a real comment", () => {
    expect(hasSlopParticipationFooter("<!--\nMade via @slopdotcash\n-->")).toBe(false);
    expect(hasSlopParticipationFooter("<!-- note -->\nMade via @slopdotcash")).toBe(true);
  });
});
