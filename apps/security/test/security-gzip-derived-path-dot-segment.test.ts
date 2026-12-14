// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { assert, describe, it } from "@effect/vitest";
import { derivedGzipPath } from "../src/scanner/inspect/gzip.ts";

const citation = `spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"`

describe("derivedGzipPath", () => {
  it(`keeps a derived gzip path inside its scan prefix (${citation})`, () => {
    assert.deepStrictEqual([derivedGzipPath("abc", "x.gz", "../../etc/passwd.bin", new Set()), derivedGzipPath("abc", "x.gz", "src/./main.ts.bin", new Set()), derivedGzipPath("abc", "x.gz", "../..", new Set()), derivedGzipPath("abc", "x.gz", "src/main.ts.bin", new Set())], ["/slop-scan/gzip/abc/etc/passwd.bin", "/slop-scan/gzip/abc/src/main.ts.bin", "/slop-scan/gzip/abc/payload.bin", "/slop-scan/gzip/abc/src/main.ts.bin"])
  })
})
