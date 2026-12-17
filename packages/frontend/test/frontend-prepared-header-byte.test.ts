import { describe, expect, it } from "vitest";
import { signedCompletesPrepared } from "../src/wallets/core/solanaWire.ts";
const wire = (header: number) => { const prepared = new Uint8Array(197); prepared[0]=2; prepared[129]=2; prepared[130]=header; prepared[132]=2; prepared.fill(7,165,197); return prepared; };
describe("prepared header byte",()=>{
  it("a prepared binding with a wrong header byte does not complete",()=>{
    const bad = wire(0); const good = wire(1);
    expect(signedCompletesPrepared(bad, bad.slice(), bad.slice(165,197))).toBe(false);
    expect(signedCompletesPrepared(good, good.slice(), good.slice(165,197))).toBe(true);
  });
});
