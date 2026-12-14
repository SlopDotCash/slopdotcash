// spec/slopbot/readyLabel.md, "A changed file is protected when it is deleted, on a default or owner path, or has no text diff"
import { describe, expect, it } from "vitest";
import { changedFileOf } from "../src/ready/protectedPaths.ts";

const file = (status: string) => ({ filename: "src/parser.ts", status, additions: 1, deletions: 1, patch: "@@ -1 +1 @@" });

describe("a changed file's change kind", () => {
  it("names each known GitHub file status", () => {
    expect(changedFileOf(file("added"), []).change).toBe("FileAdded");
    expect(changedFileOf(file("modified"), []).change).toBe("FileModified");
    expect(changedFileOf(file("removed"), []).change).toBe("FileRemoved");
    expect(changedFileOf(file("renamed"), []).change).toBe("FileRenamed");
  });

  it("reads any other status as FileOther, including Object.prototype names", () => {
    for (const status of ["copied", "changed", "unchanged", "toString", "constructor", "hasOwnProperty", "__proto__"]) {
      expect(changedFileOf(file(status), []).change).toBe("FileOther");
    }
  });
});
