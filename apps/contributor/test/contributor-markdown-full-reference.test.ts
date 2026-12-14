import { describe, expect, it } from "vitest";
import { markdownReferenceUrls } from "../src/artifacts/policy.ts";

describe("markdownReferenceUrls", () => {
  it("counts a full reference once while keeping collapsed and shortcut references (spec/contributor/artifactTransport.md, \"Story: Fetch evidence without leaking the credential or accepting partial documents\")", () => {
    const text = [
      "[see][evidence] ![alt][shot] [collapsed][] [shortcut] [see] [evidence]",
      "",
      "[see]: https://example.com/see",
      "[evidence]: https://example.com/evidence",
      "[shot]: https://example.com/shot",
      "[collapsed]: https://example.com/collapsed",
      "[shortcut]: https://example.com/shortcut",
    ].join("\n");
    expect(markdownReferenceUrls(text)).toEqual([
      { url: "https://example.com/evidence", presentation: "link" },
      { url: "https://example.com/shot", presentation: "image" },
      { url: "https://example.com/collapsed", presentation: "link" },
      { url: "https://example.com/shortcut", presentation: "link" },
      { url: "https://example.com/see", presentation: "link" },
      { url: "https://example.com/evidence", presentation: "link" },
    ]);
  });
});
