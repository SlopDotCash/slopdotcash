// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { trustedArtifacts } from "../src/artifacts/policy.ts";

describe("trustedArtifacts inline markdown parentheses", () => {
  it("keeps a balanced parenthesised release filename whole", () => {
    const url = "https://github.com/acme/widget/releases/download/pr-evidence/log(1).txt";
    const artifacts = trustedArtifacts(`[log](${url})`, ["acme/widget"]);
    expect(artifacts).toHaveLength(1);
    expect(artifacts[0]?.url).toBe(url);
    expect(artifacts[0]?.extension).toBe(".txt");
  });

  it("still reads a plain inline link and a parenthesised bare URL in prose", () => {
    const plain = "https://github.com/acme/widget/releases/download/pr-evidence/log.txt";
    expect(trustedArtifacts(`[log](${plain})`, ["acme/widget"])[0]?.url).toBe(plain);
    expect(trustedArtifacts(`(see ${plain})`, ["acme/widget"])[0]?.url).toBe(plain);
  });

  it("keeps an angle-bracket destination whose parentheses do not balance", () => {
    const url = "https://github.com/acme/widget/releases/download/pr-evidence/run(1.log";
    const artifacts = trustedArtifacts(`[log](<${url}>)`, ["acme/widget"]);
    expect(artifacts).toHaveLength(1);
    expect(artifacts[0]?.url).toBe(url);
  });
});
