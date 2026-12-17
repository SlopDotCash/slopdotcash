import { describe, expect, it } from "vitest";
import { parseArchivePatch } from "../src/corrections/reviewed/replay/archiveSignedEdits.ts";
const patch=(before:string)=>["diff --git a/src/a.ts b/src/a.ts",`index ${"a".repeat(40)}..${"b".repeat(40)} 100644`,`--- ${before}`,"+++ b/src/a.ts","@@ -1 +1 @@","-old","+new",""].join("\n");
describe("archive patch header mismatch",()=>{
  it("an archived patch naming another file in its header is refused",()=>{
    expect(()=>parseArchivePatch(patch("a/src/other.ts"))).toThrow("unsupported");
    expect(parseArchivePatch(patch("a/src/a.ts")).size).toBe(1);
  });
});
