import { describe, expect, it } from "vitest";
import { archivedOrdinaryNativeDigest } from "../src/corrections/reviewed/replay/archivedOrdinary.ts";
describe("native digest key order",()=>{
  it("the same native evidence digests alike in any key order",()=>{
    const a=[{id:"s",actorId:"1",submitted:["a"]}] as never;
    const b=[{submitted:["a"],actorId:"1",id:"s"}] as never;
    expect(archivedOrdinaryNativeDigest(a)).toBe(archivedOrdinaryNativeDigest(b));
    expect(archivedOrdinaryNativeDigest([{id:"t",actorId:"1",submitted:["a"]}] as never)).not.toBe(archivedOrdinaryNativeDigest(a));
  });
});
