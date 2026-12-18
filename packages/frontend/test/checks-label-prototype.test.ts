import { expect, it } from "vitest";
import { deadlineLabel, noticeText, phaseLabel } from "../src/screens/checks/text.ts";

it("a human-check label naming an Object.prototype member reads as unknown", () => {
  expect(phaseLabel("toString")).toBe("toString");
  expect(phaseLabel("constructor")).toBe("constructor");
  expect(deadlineLabel("hasOwnProperty")).toBeUndefined();
  expect(noticeText("valueOf")).toBeUndefined();
});

it("known human-check labels read as before", () => {
  expect(phaseLabel("Open")).toBe("Open");
  expect(deadlineLabel("Open")).toBe("Offer ends");
  expect(noticeText("DisputeOpened")).toBe("The requester disputed this check.");
});
