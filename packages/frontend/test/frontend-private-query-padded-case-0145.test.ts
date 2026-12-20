// spec/frontend/emailAction.md, "An email verify or unsubscribe token survives sign-in and is applied once to the signed-in account"
import { describe, expect, it } from "vitest";
import { withoutPrivateQuery } from "../src/screens/inbox/linkSignal.ts";

describe("private query key recorded padded or in another case", () => {
  it("still removes every private key", () => {
    expect(withoutPrivateQuery(" ? Case =1&POINTSDISPUTE=2&ok=3 ")).toBe("?ok=3");
    expect(withoutPrivateQuery("?case=1&points=2")).toBe("");
  });

  it("keeps other parameters in order", () => {
    expect(withoutPrivateQuery("?ok=1&submission=2&next=%2Fprojects")).toBe("?ok=1&next=%2Fprojects");
    expect(withoutPrivateQuery("")).toBe("");
  });
});
