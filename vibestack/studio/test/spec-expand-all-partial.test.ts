import { describe, expect, it } from "vitest";
import { storiesToggleExpands } from "../src/page/Spec.tsx";

describe("storiesToggleExpands", () => {
  it("expands when only some stories are open", () => {
    expect(storiesToggleExpands(false)).toBe(true);
  });
  it("collapses when every story is open", () => {
    expect(storiesToggleExpands(true)).toBe(false);
  });
});
