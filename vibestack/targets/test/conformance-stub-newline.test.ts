import { describe, expect, it } from "vitest";
import { conformanceStub } from "../ts.ts";
describe("conformanceStub", () => {
  it("keeps a newline in the source path inside the comment", () => {
    const stub = conformanceStub("order", "spec/order\ninjected.ts");
    expect(stub.split("\n")[0]).toContain("spec/order injected.ts");
    expect(stub).not.toContain("\ninjected.ts;");
  });
  it("quotes the import specifier", () => {
    expect(conformanceStub('a"b', "spec/a.md")).toContain('from "./a\\"b.ts";');
    expect(conformanceStub("order", "spec/order.md")).toContain('from "./order.ts";');
  });
});
