// spec/operations/release.md, "Served bytes are verified against the deployment's own source"
import { describe, expect, it } from "vitest";
import { contentTypeOf } from "../src/release/evidence/capture.vibe";

describe("operations served artifact content type", () => {
  it("an artifact extension in another case still names its type", () => {
    expect(contentTypeOf("data/report.JSON")).toBe("application/json");
    expect(contentTypeOf("docs/Notes.MD")).toBe("text/markdown");
    expect(contentTypeOf("data/leaderboard/shard.PART")).toBe("text/plain");
    expect(contentTypeOf("data/report.jsonx")).toBeUndefined();
  });
});
