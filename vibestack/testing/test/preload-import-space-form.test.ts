import { describe, expect, it } from "vitest";
import { withoutPreload } from "../../memory.ts";

describe("withoutPreload", () => {
  it("removes the preload written as a separate --import value", () => {
    expect(withoutPreload("--import /tmp/preload.ts --trace-warnings", "file:///tmp/preload.ts"))
      .toBe("--trace-warnings");
    expect(withoutPreload("--import file:///tmp/preload.ts", "file:///tmp/preload.ts")).toBeUndefined();
  });

  it("keeps other imports and options, in either form", () => {
    expect(withoutPreload("--import /tmp/other.ts --import=/tmp/preload.ts", "file:///tmp/preload.ts"))
      .toBe("--import /tmp/other.ts");
    expect(withoutPreload("--max-old-space-size=8192", "file:///tmp/preload.ts"))
      .toBe("--max-old-space-size=8192");
  });
});
