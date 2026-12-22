// spec/frontend/emailAction.md, "An email verify or unsubscribe token survives sign-in and is applied once to the signed-in account"
import { describe, expect, it } from "vitest";
import { withoutPrivateQuery } from "../src/screens/inbox/linkSignal.ts";

describe("inbox link recording spelling", () => {
  it("removes a padded private query the same as an ordinary one", () => {
    expect(withoutPrivateQuery("? Case =x&POINTS=y& keep =1&pointsDispute=z& Submission =s&Intake=i")).toBe("?keep=1");
    expect(withoutPrivateQuery("?case=x&points=y")).toBe("");
  });

  it("leaves an ordinary query unchanged", () => {
    expect(withoutPrivateQuery("?keep=1&other=2")).toBe("?keep=1&other=2");
    expect(withoutPrivateQuery("")).toBe("");
  });
});
