import { describe, expect, it } from "vitest";
import { qualifyModType } from "../../gen/solana.ts";

describe("qualifyModType", () => {
  it("qualifies a local type nested inside a standard container", () => {
    expect(qualifyModType("alloc::vec::Vec<LocalRecord>", "crate::vault"))
      .toBe("alloc::vec::Vec<crate::vault::LocalRecord>");
    expect(qualifyModType("alloc::collections::BTreeMap<alloc::string::String, LocalRecord>", "crate::vault"))
      .toBe("alloc::collections::BTreeMap<alloc::string::String, crate::vault::LocalRecord>");
  });

  it("keeps bare, referenced, primitive, and already-qualified types correct", () => {
    expect(qualifyModType("LocalRecord", "crate::vault")).toBe("crate::vault::LocalRecord");
    expect(qualifyModType("&LocalRecord", "crate::vault")).toBe("&crate::vault::LocalRecord");
    expect(qualifyModType("alloc::string::String", "crate::vault")).toBe("alloc::string::String");
    expect(qualifyModType("crate::other::LocalRecord", "crate::vault")).toBe("crate::other::LocalRecord");
    expect(qualifyModType("ruint::aliases::U256", "crate::vault")).toBe("ruint::aliases::U256");
    expect(qualifyModType("u64", "crate::vault")).toBe("u64");
  });
});
