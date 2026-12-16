import { describe, expect, it } from "vitest";
import { rustIdent, rustTypeIdent } from "../../gen/rust.ts";

describe("rust identifiers", () => {
  it("never emits a bare underscore or an empty type name", () => {
    expect(rustIdent("_")).not.toBe("_");
    expect(rustIdent("!!!")).not.toBe("_");
    expect(rustTypeIdent("")).not.toBe("");
    expect(rustTypeIdent("_")).not.toBe("_");
  });
  it("keeps ordinary names", () => {
    expect(rustIdent("totalCount")).toBe("total_count");
    expect(rustTypeIdent("Order")).toBe("Order");
  });
});
