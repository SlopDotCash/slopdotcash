// spec/slopbot/readyLabel.md, "A changed file is protected when it is deleted, on a default or owner path, or has no text diff"
import { describe, expect, it } from "vitest";
import { defaultPathReason } from "../src/ready/protectedPaths.ts";

describe("environment file protection", () => {
  it("protects an environment file on any path", () => {
    expect(defaultPathReason(".env")).not.toBeNull();
    expect(defaultPathReason(".env.production")).not.toBeNull();
    expect(defaultPathReason("config/.env.local")).not.toBeNull();
  });
  it("still leaves an example file and ordinary sources unprotected", () => {
    expect(defaultPathReason(".env.example")).toBeNull();
    expect(defaultPathReason("src/env.ts")).toBeNull();
    expect(defaultPathReason("src/index.ts")).toBeNull();
  });
});
