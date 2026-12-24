import { describe, expect, it } from "vitest";
import { runningSha256 } from "../src/digest.ts";

const hex = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

describe("a running digest finished more than once", () => {
  it("returns the same digest and ignores later updates", () => {
    const digest = runningSha256();
    digest.update(new TextEncoder().encode("abc"));
    const first = digest.finish();
    first[0] = 0;
    digest.update(new TextEncoder().encode("more"));
    expect(hex(digest.finish())).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
  it("still hashes an ordinary single finish", () => {
    const digest = runningSha256();
    digest.update(new TextEncoder().encode("a"));
    digest.update(new TextEncoder().encode("bc"));
    expect(hex(digest.finish())).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});
