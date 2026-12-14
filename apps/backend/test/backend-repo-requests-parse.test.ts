import { describe, expect, it } from "vitest";
import { parseRepoInput } from "../src/client/repoRequests.vibe";

describe("parseRepoInput", () => {
  it("strips a trailing .git from the bare form like the link form", () => {
    expect(parseRepoInput("owner/repo.git")).toBe("owner/repo");
    expect(parseRepoInput("owner/repo.GIT")).toBe("owner/repo");
    expect(parseRepoInput("https://github.com/owner/repo.git")).toBe("owner/repo");
    expect(parseRepoInput("owner/repo")).toBe("owner/repo");
  });
});
