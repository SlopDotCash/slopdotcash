import { describe, expect, it } from "vitest";
import { fileBinding } from "../src/value/retained/copyRules.ts";
describe("unknown prior binding",()=>{
  it("an unknown prior binding binds no file",()=>{
    const base={matches:1,octoberOriginalCredit:false,acceptedSubset:true};
    expect(fileBinding({...base,prior:{kind:"mystery"}} as never)).toEqual({kind:"ambiguous"});
    expect(fileBinding({...base,prior:{kind:"free"}})).toEqual({kind:"bind"});
  });
});
