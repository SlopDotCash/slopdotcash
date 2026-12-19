// spec/slopbot/readyLabel.md, "A changed file is protected when it is deleted, on a default or owner path, or has no text diff"
import { describe, expect, it } from "vitest";
import { changedFileOf } from "../src/ready/protectedPaths.ts";

const fileWith = (status: string) =>
  changedFileOf({ filename: "src/a.ts", status, additions: 1, deletions: 1, patch: "@@ -1 +1 @@\n-a\n+b" }, []);

describe("changed file status", () => {
  it("maps the known GitHub statuses as before", () => {
    expect(fileWith("added").change).toBe("FileAdded");
    expect(fileWith("modified").change).toBe("FileModified");
    expect(fileWith("removed").change).toBe("FileRemoved");
    expect(fileWith("renamed").change).toBe("FileRenamed");
  });

  it("reads an unknown status as other, not an inherited Object member", () => {
    expect(fileWith("toString").change).toBe("FileOther");
    expect(fileWith("constructor").change).toBe("FileOther");
    expect(fileWith("copied").change).toBe("FileOther");
  });
});
