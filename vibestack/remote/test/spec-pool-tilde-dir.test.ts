import { describe, expect, it } from "vitest";
import { dirOfSlug, slugOf } from "../depot.ts";
import { poolPath } from "../packs.ts";

describe("spec pool slugs", () => {
  it("a directory part holding a tilde is not two parts", () => {
    expect(slugOf("a~b/.spec-cache")).not.toBe(slugOf("a/b/.spec-cache"));
    expect(dirOfSlug(slugOf("a~b/.spec-cache"))).toBe("a~b/.spec-cache");
    expect(dirOfSlug(slugOf("a/b/.spec-cache"))).toBe("a/b/.spec-cache");
    expect(dirOfSlug(slugOf("a+b/.spec-cache"))).toBe("a+b/.spec-cache");
    expect(dirOfSlug(slugOf("plain/.spec-cache"))).toBe("plain/.spec-cache");
    expect(poolPath(`${slugOf("a~b/.spec-cache")}/prove-0123456789abcdef01234567.json.zst`)).not.toBeNull();
    expect(dirOfSlug("a+x~.spec-cache")).toBeNull();
    expect(dirOfSlug("..~.spec-cache")).toBeNull();
  });
});
