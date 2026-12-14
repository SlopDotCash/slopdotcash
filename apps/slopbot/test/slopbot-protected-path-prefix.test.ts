// spec/slopbot/readyLabel.md, "A changed file is protected when it is deleted, on a default or owner path, or has no text diff"
import { describe, expect, it } from "vitest";
import { changedFileOf, defaultPathReason } from "../src/ready/protectedPaths.ts";

describe("protected paths", () => {
  it("protects a default path behind a dot prefix", () => {
    expect(defaultPathReason(".github/workflows/ci.yml")).toBe("CI or GitHub settings");
    expect(defaultPathReason("./.github/workflows/ci.yml")).toBe("CI or GitHub settings");
    expect(defaultPathReason("././spec/index.md")).not.toBeNull();
    expect(defaultPathReason("package.json/")).toBe("a dependency manifest or lockfile");
    expect(defaultPathReason("src/index.ts")).toBeNull();
    expect(changedFileOf({ filename: "src/index.ts", status: "constructor", additions: 1, deletions: 0 }, []).change).toBe("FileOther");
  });
});
