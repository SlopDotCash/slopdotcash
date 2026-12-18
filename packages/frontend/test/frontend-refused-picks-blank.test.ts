import { describe, expect, it } from "vitest";
import { refusedText } from "../src/screens/prizes/text.ts";
describe("refused picks blank", () => {
  it("a blank refusal still names a reason", () => {
    expect(refusedText("")).toContain("the picks could not be read");
    expect(refusedText("___")).toContain("the picks could not be read");
    expect(refusedText("over_balance")).toContain("more than the prize's free balance");
  });
});
