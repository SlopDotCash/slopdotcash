// spec/frontend/emailAction.md, "An email verify or unsubscribe token survives sign-in and is applied once to the signed-in account"
import { describe, expect, it } from "vitest";
import { withoutPrivateQuery } from "../src/screens/inbox/linkSignal.ts";

describe("private query stripping", () => {
  it("removes private keys whatever their case and keeps the rest", () => {
    expect(withoutPrivateQuery("?Case=1&POINTS=2&keep=3&PointsDispute=4&submission=5")).toBe("?keep=3");
    expect(withoutPrivateQuery("?case=1&keep=3")).toBe("?keep=3");
    expect(withoutPrivateQuery("?keep=3")).toBe("?keep=3");
  });
});
