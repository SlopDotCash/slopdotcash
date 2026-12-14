import { describe, expect, it } from "vitest";
import { urlReferences } from "../src/artifacts/policy.ts";

describe("urlReferences angle-bracket destinations", () => {
  it("keeps parentheses inside an angle-bracket evidence URL", () => {
    const url = "https://github.com/example/repo/releases/download/pr-evidence/log(1).txt";
    const refs = urlReferences(`[evidence](<${url}>)`);
    expect(refs.map((r) => r.url)).toContain(url);
    expect(urlReferences(`[evidence](${url})`).map((r) => r.url)).not.toContain(url);
  });
});
