// spec/settlement/prizePots.md, "Story: Create a prize pot"; spec/settlement/prizePots.md, "A pot's repositories are all listed projects when it is created"
import { describe, expect, it } from "vitest";
import { pickerRows } from "../src/screens/prizes/NewPrizePage.tsx";

const names = Array.from({ length: 60 }, (_, index) => `octo/repo-${index}`);

describe("prize repository picker rows", () => {
  it("keeps every picked repo visible even when matches overflow the shown cap", () => {
    const picked = names.slice(40, 60);
    const { rows, hidden } = pickerRows(names, picked, "octo/");
    expect(rows.slice(0, picked.length)).toEqual(picked);
    expect(rows).toHaveLength(picked.length + 30);
    expect(hidden).toBe(10);
  });

  it("reports matches hidden behind the cap instead of dropping them silently", () => {
    const { rows, hidden } = pickerRows(names, [], "octo/repo-");
    expect(rows).toHaveLength(30);
    expect(hidden).toBe(30);
  });

  it("shows only the picked repos while no search is typed", () => {
    expect(pickerRows(names, ["octo/repo-59"], "")).toEqual({ rows: ["octo/repo-59"], hidden: 0 });
  });
});
