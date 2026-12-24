import { describe, expect, it } from "vitest";
import { withoutPrivateQuery } from "../src/screens/inbox/linkSignal.ts";

describe("private inbox query keys in another case", () => {
  it("strips them however they are capitalised and keeps the rest", () => {
    expect(withoutPrivateQuery("?Case=abc&POINTS=3&pointsDispute=x&src=hn&Case=def")).toBe("?src=hn");
    expect(withoutPrivateQuery("?case=abc&src=hn")).toBe("?src=hn");
    expect(withoutPrivateQuery("?cases=abc&src=hn")).toBe("?cases=abc&src=hn");
    expect(withoutPrivateQuery("?Intake=abc")).toBe("");
  });
});
