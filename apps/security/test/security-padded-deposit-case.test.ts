import { describe, expect, it } from "vitest";
import { depositHeldFor } from "../src/deposit/hold.ts";
describe("padded deposit case", () => {
  it("a padded case id still names its deposit hold", () => {
    expect(depositHeldFor(" case-1 ").params).toEqual(["case-1"]);
    expect(depositHeldFor("case-1").params).toEqual(["case-1"]);
  });
});
