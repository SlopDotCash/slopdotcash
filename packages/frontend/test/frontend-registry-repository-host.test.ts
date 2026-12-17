import { describe, expect, it } from "vitest";
import { repositoryRegistryOf } from "../src/reads/registryTerms.ts";
const boot=(githubUrl:string)=>({projects:[{id:"p",status:"active",authority:{repositoryNodeId:"R1"},repositories:[{id:"r",displayName:"R",githubUrl,description:"",integrationBranch:"main"}],skill:{sourcePath:"s"}}]}) as never;
describe("registry repository host",()=>{
  it("a repository url on another host registers nothing",()=>{
    expect(repositoryRegistryOf(boot("https://evil.example/owner/repo")).registered).toEqual([]);
    expect(repositoryRegistryOf(boot("https://github.com/owner/repo/extra")).registered).toEqual([]);
    expect(repositoryRegistryOf(boot("https://github.com/owner/repo")).registered).toHaveLength(1);
  });
});
