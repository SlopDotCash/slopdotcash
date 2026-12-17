import { describe, expect, it } from "vitest";
import { templateAssets } from "../src/qualification/flags/transport.ts";
describe("template assets method",()=>{
  it("the template index answers only a read",async()=>{
    const assets=templateAssets("abc");
    await expect(assets.fetch(new Request("https://example.test/skill-templates/index.json",{method:"POST"}))).resolves.toMatchObject({status:404});
    await expect(assets.fetch(new Request("https://example.test/skill-templates/index.json"))).resolves.toMatchObject({status:200});
  });
});
