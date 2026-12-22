// spec/frontend/navigation.md, "Administration sections and project selection are parameters of the one Administration page"
import { describe, expect, it } from "vitest";
import { networkName } from "../src/screens/admin/projects.ts";

describe("network name recording spelling", () => {
  it("reads a padded or capitalised network the same as an ordinary one", () => {
    expect(networkName(" Base ")).toBe(networkName("base"));
    expect(networkName("base")).toBe("Base");
  });

  it("still reads an unknown network as itself, trimmed", () => {
    expect(networkName(" Custom Chain ")).toBe("Custom Chain");
  });
});
