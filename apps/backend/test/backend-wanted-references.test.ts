// spec/backend/wantedItems.md, "Story: Find the wanted work of a project"
import { describe, expect, it } from "vitest"
import { wantedReferences } from "../src/client/wantedItems.vibe"

describe("wanted references (spec/backend/wantedItems.md, "Story: Find the wanted work of a project")", () => {
  it("an anchor with a suffix after the number names no wanted item", () => {
    expect(wantedReferences("Slop-Wanted: https://slop.cash/projects/demo#wanted-12x")).toEqual([])
    expect(wantedReferences("Slop-Wanted: https://slop.cash/projects/demo#wanted-12-3")).toEqual([])
    expect(wantedReferences("Slop-Wanted: https://slop.cash/projects/demo#wanted-12_")).toEqual([])
  })
  it("the exact anchor still names its wanted item", () => {
    expect(wantedReferences("Slop-Wanted: https://slop.cash/projects/demo#wanted-12")).toEqual([
      { projectId: "demo", number: 12 },
    ])
    expect(wantedReferences("[wanted](https://slop.cash/projects/demo#wanted-12)." )).toEqual([
      { projectId: "demo", number: 12 },
    ])
  })
})
