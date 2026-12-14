import { describe, expect, it } from "vitest";
import { expandListHelpers } from "../../parse.ts";

describe("expandListHelpers", () => {
  it("calls a conditional predicate as a whole", () => {
    expect(expandListHelpers("pure val ok = xs.every(if (c) then f else g)\n")).toContain(
      ".foldl(true, (std_every_0, std_x_0) => true and ((if (c) then f else g)(std_x_0)))",
    );
  });

  it("still expands a lambda and a named predicate", () => {
    expect(expandListHelpers("pure val ok = xs.every(x => x > 0)\n")).toContain(
      ".foldl(true, (std_every_0, x) => std_every_0 and (x > 0))",
    );
    expect(expandListHelpers("pure val ok = xs.some(isOpen)\n")).toContain("(isOpen)(std_x_0)");
  });
});
