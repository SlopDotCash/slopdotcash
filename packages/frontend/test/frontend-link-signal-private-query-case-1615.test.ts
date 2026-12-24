import { describe, expect, it } from "vitest";
import { withoutPrivateQuery } from "../src/screens/inbox/linkSignal.ts";

describe("a private query recorded in another spelling", () => {
  it("still leaves the link while ordinary parameters survive", () => {
    expect(withoutPrivateQuery("?Case=1&POINTS=2&points_dispute=3&ok=1")).toBe("?ok=1");
    expect(withoutPrivateQuery("?submission-id=4&Intake=5&ok=1")).toBe("?submission-id=4&ok=1");
    expect(withoutPrivateQuery("?case=1&pointsDispute=3&ok=1")).toBe("?ok=1");
  });
  it("still returns nothing when only private keys remain", () => {
    expect(withoutPrivateQuery("?CASE=1")).toBe("");
    expect(withoutPrivateQuery("")).toBe("");
    expect(withoutPrivateQuery("?ok=1")).toBe("?ok=1");
  });
});
