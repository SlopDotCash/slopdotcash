// spec/frontend/emailAction.md, "An email verify or unsubscribe token survives sign-in and is applied once to the signed-in account"
import { describe, expect, it } from "vitest";
import { withoutPrivateQuery } from "../src/screens/inbox/linkSignal.ts";

describe("private query removal", () => {
  it("removes private parameters written in capitals or padded", () => {
    expect(withoutPrivateQuery("?Case=abc&POINTS=9&project=engine")).toBe("?project=engine");
    expect(withoutPrivateQuery("?%20submission%20=abc&pointsDispute=1")).toBe("");
  });

  it("still removes the ordinary spellings and keeps the rest", () => {
    expect(withoutPrivateQuery("?case=abc&intake=1&tab=inbox")).toBe("?tab=inbox");
    expect(withoutPrivateQuery("")).toBe("");
  });
});
