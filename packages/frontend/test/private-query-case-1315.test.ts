import { describe, expect, it } from "vitest";
import { withoutPrivateQuery } from "../src/screens/inbox/linkSignal.ts";

describe("withoutPrivateQuery", () => {
  it("strips private keys whatever their case", () => {
    expect(withoutPrivateQuery("?Points=1&CASE=2&PointsDispute=3&keep=4")).toBe("?keep=4");
  });
  it("still strips the exact spellings and keeps the rest", () => {
    expect(withoutPrivateQuery("?case=1&keep=4")).toBe("?keep=4");
    expect(withoutPrivateQuery("?keep=4")).toBe("?keep=4");
  });
});
