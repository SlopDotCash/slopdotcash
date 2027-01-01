// Spec citation: Per the WOFF2 spec, totalCompressedSize is the size of the compressed font data block stored after the 48-byte header, so it cannot exceed the bytes remaining after the header.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";
const u16=(v:number):number[]=>[(v>>8)&0xff,v&0xff];const u32=(v:number):number[]=>[(v>>>24)&0xff,(v>>>16)&0xff,(v>>>8)&0xff,v&0xff];const ascii=(t:string):number[]=>[...t].map(c=>c.charCodeAt(0));
const woff2=(compressed:number)=>{const head=[...ascii("wOF2"),...u32(0x00010000),...u32(52),...u16(1),...u16(0),...u32(28),...u32(compressed),...u16(1),...u16(0),...u32(0),...u32(0),...u32(0),...u32(0),...u32(0)];return new Uint8Array([...head,0,0,0,0]);};
describe("scanner WOFF2 totalCompressedSize",()=>{it("admits a compressed block that fits after the header",()=>{expect(wellFormedImage("a.woff2",woff2(0))).toBe("woff2");expect(wellFormedImage("a.woff2",woff2(4))).toBe("woff2");});it("rejects a compressed block larger than the remaining data",()=>{expect(wellFormedImage("a.woff2",woff2(5))).toBeNull();expect(wellFormedImage("a.woff2",woff2(100))).toBeNull();});});
