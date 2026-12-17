import { describe, expect, it } from "vitest";
import { cyclePoolFunding } from "../src/kernels/poolFunding.ts";
describe("negative committed cycle",()=>{
  it("a negative committed amount funds no cycle amount",()=>{
    expect(cyclePoolFunding({cycleId:"2026-12",fundingState:"committed",committedMinor:-5n,deployments:[]}).fundedMinor).toBe(0n);
    expect(cyclePoolFunding({cycleId:"2026-12",fundingState:"committed",committedMinor:5n,deployments:[]}).fundedMinor).toBe(5n);
  });
});
