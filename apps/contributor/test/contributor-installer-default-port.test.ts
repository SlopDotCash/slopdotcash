// spec/contributor/skillAuthority.md, "Only the exact GitHub API authority receives the optional credential"
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { createInstallCommand, productionAuthority } from "../src/render/installerProgram.ts";

function originIdentities(pairs: ReadonlyArray<readonly [string, string]>): boolean[] {
  const result = createInstallCommand({
    artifactOrigin: "https://slop.cash",
    skillsRoot: "/tmp/skills",
    skillName: "contribute-to-eliza",
    skillRepositoryPath: "skills/contribute-to-eliza",
    authority: productionAuthority,
  });
  if (result.kind !== "text") throw new Error(result.message);
  const start = result.text.indexOf("def origin_identity(url):");
  const fn = result.text.slice(start, result.text.indexOf("\n\n\n", start));
  const script = [
    "import os, urllib.parse, urllib.request",
    fn,
    `pairs = ${JSON.stringify(pairs)}`,
    "for a, b in pairs: print(origin_identity(a) == origin_identity(b))",
  ].join("\n");
  return execFileSync("python3", ["-c", script], { encoding: "utf8" }).trim().split("\n").map((line) => line === "True");
}

describe("installer origin identity", () => {
  it("treats an explicitly written default port as the same authority", () => {
    expect(originIdentities([
      ["https://api.github.com/repos/x", "https://api.github.com:443/repos/x"],
      ["http://127.0.0.1:80/x", "http://127.0.0.1/x"],
    ])).toEqual([true, true]);
  });

  it("keeps another port, scheme, or host a different authority", () => {
    expect(originIdentities([
      ["https://api.github.com/x", "https://api.github.com:8443/x"],
      ["https://api.github.com/x", "http://api.github.com/x"],
      ["https://api.github.com/x", "https://raw.githubusercontent.com/x"],
    ])).toEqual([false, false, false]);
  });
});
