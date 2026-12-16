import { describe, expect, it } from "vitest"
import { inventoryBinds } from "../src/admission/binding.ts"

describe("inventory exact keys (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")", () => {
  it("a comma-joined key name does not satisfy the exact-key gate", () => {
    const source = Object.assign(
      Object.create({
        schemaVersion: "slop-scan-inventory-v2",
        items: [],
        artifacts: [],
        visibilityGaps: [],
      }),
      { "artifacts,items": [], "schemaVersion,visibilityGaps": [] },
    )
    expect(inventoryBinds(source, source, { artifacts: [] }, [])).toBe(false)
  })
  it("the exact inventory keys still bind", () => {
    const source = {
      schemaVersion: "slop-scan-inventory-v2",
      items: [],
      artifacts: [],
      visibilityGaps: [],
    }
    expect(inventoryBinds(source, source, { artifacts: [] }, [])).toBe(true)
  })
})
