import { describe, expect, it } from "vitest";
import { stripScriptComments, stripSimpleComments } from "../conform.ts";
describe("comment stripping with string literals", () => {
  it("keeps code after comment markers inside strings", () => {
    expect(stripScriptComments('const u = "https://example.test"; import { apply } from "../gen/foo.effect.ts"; // note')).toContain("import { apply }");
    expect(stripSimpleComments('const u = "https://example.test"; use gen::foo_machine;', "c")).toContain("use gen::foo_machine;");
    expect(stripSimpleComments('tag = "#tag"; import gen.foo  # note', "py")).toContain("import gen.foo");
  });
  it("still removes real comments", () => {
    expect(stripScriptComments("const a = 1; // import { apply }")).not.toContain("apply");
    expect(stripSimpleComments("x = 1  # import gen.foo", "py")).not.toContain("gen.foo");
    expect(stripSimpleComments("let a = 1; /* use gen::foo_machine; */", "c")).not.toContain("foo_machine");
  });
});
