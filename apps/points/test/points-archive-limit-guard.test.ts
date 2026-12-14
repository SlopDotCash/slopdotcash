// spec/points/assessmentAudit.md, "Story: Audit the assessments of a historical scope before owner review"
import { describe, expect, it } from "vitest";
import { onlyZipEntry } from "../src/corrections/reviewed/replay/archive.ts";

const archive = new Uint8Array(Buffer.from("504b030414000000000033528e5d5de5d0a9110000001100000005000000612e74787468656c6c6f20776f726c642068656c6c6f504b0102140314000000000033528e5d5de5d0a91100000011000000050000000000000000000000800100000000612e747874504b0506000000000100010033000000340000000000", "hex"));

describe("onlyZipEntry limit", () => {
  it("refuses a non-finite or fractional limit instead of reading past it", () => {
    expect(onlyZipEntry(archive, "a.txt", 100)?.length).toBe(17);
    expect(onlyZipEntry(archive, "a.txt", 5)).toBeNull();
    expect(onlyZipEntry(archive, "a.txt", Number.NaN)).toBeNull();
    expect(onlyZipEntry(archive, "a.txt", Number.POSITIVE_INFINITY)).toBeNull();
    expect(onlyZipEntry(archive, "a.txt", -1)).toBeNull();
    expect(onlyZipEntry(archive, "a.txt", 17.5)).toBeNull();
  });
});
