import { describe, expect, it } from "vitest";
import { decodeSignedEvm } from "../src/qualification/escrow/envelope.ts";
const bytes=(hex:string)=>Uint8Array.from(hex.match(/../gu)??[],(b)=>Number.parseInt(b,16));
const cat=(parts:Uint8Array[])=>{const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let at=0;for(const p of parts){out.set(p,at);at+=p.length;}return out;};
const enc=(value:Uint8Array)=>value.length===1&&(value[0]??0)<128?value:cat([Uint8Array.of(128+value.length),value]);
const list=(parts:Uint8Array[])=>{const body=cat(parts);return cat([Uint8Array.of(192+body.length),body]);};
const hex=(value:Uint8Array)=>`0x${[...value].map((b)=>b.toString(16).padStart(2,"0")).join("")}`;
function signed(access:Uint8Array):string{
  const fields=[enc(bytes("01")),enc(new Uint8Array(0)),enc(bytes("01")),enc(bytes("02")),enc(bytes("5208")),enc(new Uint8Array(20).fill(17)),enc(new Uint8Array(0)),enc(new Uint8Array(0)),access,enc(new Uint8Array(0)),enc(bytes("01")),enc(bytes("01"))];
  return hex(cat([Uint8Array.of(2),list(fields)]));
}
describe("access list not list",()=>{
  it("a signed transaction access list that is not a list is malformed",()=>{
    expect(decodeSignedEvm(signed(enc(bytes("1234")))).kind).toBe("malformed");
    expect(decodeSignedEvm(signed(list([]))).kind).toBe("decoded");
  });
});
