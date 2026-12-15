// spec/settlement/monthly.md, "The trusted workflow proposes in the first three days for an active, funded project with a registered vault"
import { assert, describe, it } from "@effect/vitest"
import { parsePeriod, shiftPeriod } from "../src/kernels/calendar.ts"

const citation = `spec/settlement/monthly.md, "The trusted workflow proposes in the first three days for an active, funded project with a registered vault"`

describe("shiftPeriod", () => {
  it(`shifts only by whole months (${citation})`, () => {
    const period = parsePeriod("2026-12")
    if (period === undefined) throw new Error("period")
    const refused = (months: number) => { try { shiftPeriod(period, months); return false } catch { return true } }
    assert.deepStrictEqual([refused(0.5), refused(Number.NaN), refused(Number.POSITIVE_INFINITY), shiftPeriod(period, 1), shiftPeriod(period, -1)], [true, true, true, 202701, 202611])
  })
})
