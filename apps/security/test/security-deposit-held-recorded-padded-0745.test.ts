// spec/security/reportDeposit.md, "A report that waits for its deposit belongs to its reporter alone"
import { describe, expect, it } from "vitest";
import { depositHeldFor, depositHeldOn } from "../src/deposit/hold.ts";

describe("deposit hold recording spelling", () => {
  it("names a padded deposit hold the same as an ordinary one", () => {
    expect(depositHeldOn(" Security_Cases . ID " as never)).toEqual(depositHeldOn("security_cases.id"));
    expect(depositHeldOn(" C.ID " as never)).toEqual(depositHeldOn("c.id"));
    expect(depositHeldFor(" case-1 ")).toEqual(depositHeldFor("case-1"));
  });

  it("still names an ordinary deposit hold as before", () => {
    expect(depositHeldOn("d.case_id").text).toContain("rd.case_id = d.case_id");
    expect(depositHeldFor("case-1").params).toEqual(["case-1"]);
  });
});
