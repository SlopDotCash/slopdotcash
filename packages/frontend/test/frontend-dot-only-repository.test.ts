import { describe, expect, it } from "vitest";
import { validRepositoryPath } from "../src/flows/projects/proposal.ts";
describe("dot only repository",()=>{
  it("a repository path of dots alone is not a path",()=>{
    expect(validRepositoryPath(".../repo")).toBe(false);
    expect(validRepositoryPath("owner/...")).toBe(false);
    expect(validRepositoryPath("owner/repo")).toBe(true);
  });
});
