import { describe, expect, it } from "vitest";
import { pulled } from "../src/evidence/pulled.ts";
describe("empty evidence chunk",()=>{
  it("an empty evidence chunk is not a delivered part",async()=>{
    const parts=[new Uint8Array(0),new Uint8Array([7])];
    const reader=pulled({next:async()=>parts.shift(),cancel:async()=>undefined}).getReader();
    expect([...((await reader.read()).value??[])]).toEqual([7]);
    expect((await reader.read()).done).toBe(true);
  });
});
