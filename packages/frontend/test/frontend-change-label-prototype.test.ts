import { describe, expect, it } from "vitest";
import { changeLabel } from "../src/screens/admin/editor.ts";
describe("change label prototype", () => {
  it("a field named like a prototype member keeps its own label", () => {
    expect(changeLabel("constructor")).toBe("constructor");
    expect(changeLabel("toString")).toBe("toString");
    expect(changeLabel("name")).toBe("Project name");
    expect(changeLabel("listingTier")).toBe("Discovery placement");
  });
});
