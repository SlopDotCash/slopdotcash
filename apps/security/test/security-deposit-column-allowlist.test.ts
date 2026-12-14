// spec/security/reportDeposit.md, "A report that waits for its deposit belongs to its reporter alone"
import { assert, describe, it } from "@effect/vitest";
import { depositHeldFor, depositHeldOn } from "../src/deposit/hold.ts";

const citation = `spec/security/reportDeposit.md, "A report that waits for its deposit belongs to its reporter alone"`

describe("depositHeldOn", () => {
  it(`reads an unlisted deposit column as no case (${citation})`, () => {
    assert.deepStrictEqual([depositHeldOn("c.id").text.includes("rd.case_id = c.id"), depositHeldOn("security_cases.id").text.includes("rd.case_id = security_cases.id"), depositHeldOn("c.id OR 1=1 --" as never).text.includes("OR 1=1"), depositHeldOn("c.id OR 1=1 --" as never).text.includes("rd.case_id = NULL"), depositHeldFor("case-1").params], [true, true, false, true, ["case-1"]])
  })
})
