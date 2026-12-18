import { describe, expect, it } from "vitest";
import { withOwnerLinks } from "../src/kernels/projectLinks.ts";
describe("owner links case", () => {
  it("a cased website or X key does not survive beside the owner's links", () => {
    expect(withOwnerLinks({ Website: "https://old.example", X: "https://x.com/old", docs: "https://docs.example" }, "https://new.example", null)).toEqual({
      docs: "https://docs.example",
      website: "https://new.example",
    });
    expect(withOwnerLinks({ docs: "https://docs.example" }, null, "https://x.com/new")).toEqual({ docs: "https://docs.example", x: "https://x.com/new" });
  });
});
