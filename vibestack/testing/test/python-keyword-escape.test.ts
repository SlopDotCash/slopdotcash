import { describe, expect, it } from "vitest";
import { pyIdent } from "../../gen/python.ts";

describe("pyIdent", () => {
  it("escapes a keyword without landing on the name that already ends in an underscore", () => {
    expect(pyIdent("class")).toBe("class_");
    expect(pyIdent("class_")).toBe("class__");
    expect(pyIdent("class__")).toBe("class___");
    expect(pyIdent("from")).toBe("from_");
    expect(pyIdent("from_")).toBe("from__");
  });

  it("leaves ordinary names alone", () => {
    expect(pyIdent("klass")).toBe("klass");
    expect(pyIdent("class_name")).toBe("class_name");
    expect(pyIdent("_class")).toBe("_class");
    expect(pyIdent("_")).toBe("_");
  });
});
