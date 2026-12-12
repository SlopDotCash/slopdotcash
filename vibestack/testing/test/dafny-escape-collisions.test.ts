import { describe, expect, it } from "vitest";
import { escapeDafny } from "../../gen/dafny.ts";

describe("escapeDafny", () => {
  it("keeps the established spellings", () => {
    expect(escapeDafny("by")).toBe("by_");
    expect(escapeDafny("seq")).toBe("seq_");
    expect(escapeDafny("_tmp")).toBe("i_tmp");
    expect(escapeDafny("order")).toBe("order");
  });

  it("never spells two different names the same way", () => {
    const names = ["_x", "i_x", "ii_x", "seq", "seq_", "seq__", "_seq", "i_seq", "_", "__", "i_", "x_", "_x_"];
    const escaped = names.map(escapeDafny);
    expect(new Set(escaped).size).toBe(names.length);
    for (const name of escaped) expect(name.startsWith("_")).toBe(false);
  });
});
