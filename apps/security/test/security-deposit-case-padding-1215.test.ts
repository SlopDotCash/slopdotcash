// spec/security/reportDeposit.md, "A report that waits for its deposit belongs to its reporter alone"
import { describe, expect, it } from "vitest";
import { depositHeldFor } from "../src/deposit/hold.ts";

describe("deposit case id spelling reading", () => {
  it("binds a padded case id as that case", () => {
    expect(depositHeldFor("case-1").params).toEqual(["case-1"]);
    expect(depositHeldFor(" case-1 ").params).toEqual(["case-1"]);
    expect(depositHeldFor("case-1").text).toContain("security_report_deposits");
  });
});
