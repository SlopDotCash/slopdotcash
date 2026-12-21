// spec/frontend/emailAction.md, "An email verify or unsubscribe token survives sign-in and is applied once to the signed-in account"
import { describe, expect, it } from "vitest";
import { withoutPrivateQuery } from "../src/screens/inbox/linkSignal.ts";

describe("withoutPrivateQuery", () => {
  it("strips a private key spelled with capitals", () => {
    expect(withoutPrivateQuery("?Case=abc&POINTS=10&PointsDispute=7&keep=1")).toBe("?keep=1");
  });

  it("still strips the lowercase spelling and keeps an ordinary key", () => {
    expect(withoutPrivateQuery("?case=abc&keep=1")).toBe("?keep=1");
    expect(withoutPrivateQuery("?keep=1")).toBe("?keep=1");
  });
});
