// spec/operations/backup.md, "One cycle copies an ordered verified prefix and completes one manifest"
import { describe, expect, it } from "vitest";
import { runningSha256 } from "../src/digest.ts";

const hex = (bytes: Uint8Array): string => [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");

describe("running digest finish", () => {
  it("returns the same digest when finished twice, even after a late update", () => {
    const digest = runningSha256();
    digest.update(new TextEncoder().encode("abc"));
    const first = digest.finish();
    expect(hex(first)).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    digest.update(new TextEncoder().encode("more"));
    expect(hex(digest.finish())).toBe(hex(first));
  });

  it("hands out a copy, so mutating a returned digest changes nothing", () => {
    const digest = runningSha256();
    digest.update(new TextEncoder().encode("abc"));
    const first = digest.finish();
    first[0] = 0;
    expect(hex(digest.finish())).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});
