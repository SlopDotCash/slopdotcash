import { describe, expect, it } from "vitest";
import { submitNoteDraft } from "../src/page/Prototypes.tsx";

describe("submitNoteDraft", () => {
  it("resets saving when the mutation throws", async () => {
    const calls: boolean[] = [];
    let cleared = false;
    await expect(submitNoteDraft({
      trimmed: "note",
      saving: false,
      mutate: async () => { throw new Error("offline"); },
      clear: () => { cleared = true; },
      setSaving: (v) => { calls.push(v); },
    })).rejects.toThrow("offline");
    expect(calls).toEqual([true, false]);
    expect(cleared).toBe(false);
  });
  it("clears and resets on success", async () => {
    const calls: boolean[] = [];
    let cleared = false;
    await submitNoteDraft({
      trimmed: "note",
      saving: false,
      mutate: async () => ({ ok: true }),
      clear: () => { cleared = true; },
      setSaving: (v) => { calls.push(v); },
    });
    expect(calls).toEqual([true, false]);
    expect(cleared).toBe(true);
  });
});
