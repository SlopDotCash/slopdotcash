import { describe, expect, it } from "vitest";
import { inline } from "../src/page/text.tsx";

describe("inline", () => {
  it("a malformed percent escape in a link does not throw", () => {
    expect(inline("[x](100%.md)", "spec/index.md")).toContain("[x](100%.md)");
    expect(inline("plain", "spec/index.md")).toEqual(["plain", ""]);
  });
});
