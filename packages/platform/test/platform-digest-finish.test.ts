// spec/operations/backup.md, "One cycle copies an ordered verified prefix and completes one manifest"
import { describe, expect, it } from "vitest";
import { runningSha256 } from "../src/digest.ts";

describe("running sha256", () => {
  it("finishes once and returns the same digest after", () => {
    const digest = runningSha256();
    digest.update(new Uint8Array([1, 2, 3]));
    const first = digest.finish();
    expect(digest.finish()).toEqual(first);
    digest.update(new Uint8Array([4]));
    expect(digest.finish()).toEqual(first);
    const other = runningSha256();
    other.update(new Uint8Array([1, 2, 3]));
    expect(other.finish()).toEqual(first);
  });
});
