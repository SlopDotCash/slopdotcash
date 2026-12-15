// spec/security/reportDeposit.md, "A paid deposit is sent back on a first response and kept only after a keeping close stood seven days"
import { assert, describe, it } from "@effect/vitest"
import { reportDepositStatus } from "../src/projections/reportDeposit.ts"

const citation = `spec/security/reportDeposit.md, "A paid deposit is sent back on a first response and kept only after a keeping close stood seven days"`

describe("reportDepositStatus", () => {
  it(`shows a zero amount as zero (${citation})`, () => {
    assert.deepStrictEqual([reportDepositStatus({ state: "needed", amount: "0", payPath: null })?.amountText, reportDepositStatus({ state: "needed", amount: "00", payPath: null })?.amountText], ["0 SLOP", null])
  })
})
