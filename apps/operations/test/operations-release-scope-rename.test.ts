// spec/operations/releaseCoverage.md, "Pull requests select affected work and nightly verification always runs in full"
import { describe, expect, it } from "vitest";
import { affectedOf, changedPathsOf, selectedModels } from "../src/release/coverage/scope.vibe";

describe("changedPathsOf", () => {
  it("keeps both sides of a rename so the removed path still selects its checks", () => {
    const files = changedPathsOf("R100\0packages/ui/src/Widget.tsx\0docs/Widget.md\0");
    expect(files).toEqual(["packages/ui/src/Widget.tsx", "docs/Widget.md"]);
    expect(affectedOf(files).browserUI).toBe(true);
  });

  it("selects both browser lanes for the shared platform and ports dependencies", () => {
    expect(affectedOf(["packages/platform/src/http.vibe"])).toMatchObject({ browserUI: true, browserAPI: true });
    expect(affectedOf(["packages/ports/src/backend.vibe"])).toMatchObject({ browserUI: true, browserAPI: true });
  });

  it("keeps both sides of a copy and the single path of other changes", () => {
    expect(changedPathsOf("C75\0spec/foo.md\0spec/bar.md\0M\0README.md\0D\0spec/old.md\0A\0docs/new.md\0")).toEqual([
      "spec/foo.md",
      "spec/bar.md",
      "README.md",
      "spec/old.md",
      "docs/new.md",
    ]);
    expect(selectedModels(changedPathsOf("R100\0spec/foo.md\0docs/foo.md\0"), true, false)).toBe("foo");
  });

  it("reads an empty diff as no files", () => {
    expect(changedPathsOf("")).toEqual([]);
  });
});
