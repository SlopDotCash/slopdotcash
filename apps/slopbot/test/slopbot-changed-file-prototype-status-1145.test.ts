// spec/slopbot/readyLabel.md, "A changed file is protected when it is deleted, on a default or owner path, or has no text diff"
import { describe, expect, it } from "vitest";
import { changedFileOf } from "../src/ready/protectedPaths.ts";

describe("changed file status reading", () => {
  it("reads an unknown status named like a prototype member as FileOther", () => {
    for (const status of ["constructor", "toString", "__proto__", "hasOwnProperty"]) {
      expect(changedFileOf({ filename: "a.ts", status, additions: 1, deletions: 0, patch: "x" }, []).change).toBe("FileOther");
    }
    expect(changedFileOf({ filename: "a.ts", status: "added", additions: 1, deletions: 0, patch: "x" }, []).change).toBe("FileAdded");
    expect(changedFileOf({ filename: "a.ts", status: "copied", additions: 1, deletions: 0, patch: "x" }, []).change).toBe("FileOther");
  });
});
