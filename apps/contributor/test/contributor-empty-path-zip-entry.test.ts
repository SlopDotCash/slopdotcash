import { describe, expect, it } from "vitest";
import { storedZip } from "../src/render/archive.ts";
describe("empty path zip entry",()=>{
  it("a stored archive carries no nameless entry",()=>{
    const archive=storedZip([{path:"",bytes:new Uint8Array([1])},{path:"a.txt",bytes:new Uint8Array([2])}]);
    const view=new DataView(archive.buffer,archive.byteOffset,archive.byteLength);
    expect(view.getUint16(archive.length-22+10,true)).toBe(1);
    expect(storedZip([{path:"a.txt",bytes:new Uint8Array([2])}]).length).toBe(archive.length);
  });
});
