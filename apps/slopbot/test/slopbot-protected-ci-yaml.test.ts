// spec/slopbot/readyLabel.md, "A changed file is protected when it is deleted, on a default or owner path, or has no text diff"
import { describe, expect, it } from "vitest";
import { defaultPathReason } from "../src/ready/protectedPaths.ts";

describe("defaultPathReason CI files", () => {
  it("protects the other spellings CI services read", () => {
    expect(defaultPathReason(".gitlab-ci.yaml")).toBe("CI or GitHub settings");
    expect(defaultPathReason("nested/.gitlab-ci.yaml")).toBe("CI or GitHub settings");
    expect(defaultPathReason("azure-pipelines.yaml")).toBe("CI or GitHub settings");
    expect(defaultPathReason(".appveyor.yml")).toBe("CI or GitHub settings");
    expect(defaultPathReason(".woodpecker.yaml")).toBe("CI or GitHub settings");
    expect(defaultPathReason("nested/.woodpecker.yaml")).toBe("CI or GitHub settings");
  });

  it("keeps the established spellings and ordinary files as they were", () => {
    expect(defaultPathReason(".gitlab-ci.yml")).toBe("CI or GitHub settings");
    expect(defaultPathReason("azure-pipelines.yml")).toBe("CI or GitHub settings");
    expect(defaultPathReason("appveyor.yml")).toBe("CI or GitHub settings");
    expect(defaultPathReason("src/gitlab-ci.yaml")).toBeNull();
    expect(defaultPathReason("docs/pipelines.yaml")).toBeNull();
  });
});
