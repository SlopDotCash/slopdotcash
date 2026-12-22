// spec/frontend/emailAction.md, "An email verify or unsubscribe token survives sign-in and is applied once to the signed-in account"
import { describe, expect, it } from "vitest";
import { withoutPrivateQuery } from "../src/screens/inbox/linkSignal.ts";

describe("private query key recording spelling", () => {
  it("removes a padded private key the same as an ordinary one", () => {
    expect(withoutPrivateQuery("?%20Case%20=1&keep=2")).toBe("?keep=2");
    expect(withoutPrivateQuery("?POINTSDISPUTE=1&keep=2")).toBe("?keep=2");
    expect(withoutPrivateQuery("?case=1&keep=2")).toBe("?keep=2");
  });

  it("still keeps ordinary keys and drops an all-private address", () => {
    expect(withoutPrivateQuery("?%20keep%20=2")).toBe("?keep=2");
    expect(withoutPrivateQuery("?case=1")).toBe("");
    expect(withoutPrivateQuery("")).toBe("");
  });
});
