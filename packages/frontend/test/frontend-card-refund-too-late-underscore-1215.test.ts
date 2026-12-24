import { describe, expect, it } from "vitest";
import { refundText, refundWords } from "../src/screens/cards/text.ts";

describe("a card refund recorded with underscores", () => {
  it("still shows its words", () => {
    expect(refundText("too_late")).toBe(refundWords["too-late"]);
    expect(refundText("too_late")).toContain("that time has passed");
    expect(refundText("already_asked")).toBe(refundWords["already-asked"]);
    expect(refundText("Already Asked")).toContain("You asked for your first charge back");
    expect(refundText("too-late")).toBe(refundWords["too-late"]);
    expect(refundText("available")).toBe(refundWords.available);
  });
  it("still shows nothing for none or an unknown state", () => {
    expect(refundText("none")).toBe("");
    expect(refundText("mystery")).toBe("");
  });
});
