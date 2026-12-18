
import { describe, expect, it } from "vitest";
import { onlyTo } from "../src/testing.ts";
describe("mail destination case", () => {
  it("an allowed destination in another case still receives", () => {
    const sink = onlyTo(["ops@example.com"], () => "sent");
    expect(sink({ from: "a@example.com", to: "Ops@Example.com", raw: "" })).toBe("sent");
    expect(sink({ from: "a@example.com", to: "other@example.com", raw: "" })).toContain("not an allowed destination");
  });
});
