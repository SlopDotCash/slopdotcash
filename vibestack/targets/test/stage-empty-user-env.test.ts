import { describe, expect, it } from "vitest";
import { resolveStage } from "../../alchemy.ts";

describe("resolveStage user slug", () => {
  it("falls through an empty USER to USERNAME", () => {
    expect(resolveStage({ env: { USER: "  ", USERNAME: "Alice Smith" }, cwd: "/tmp" })).toMatchObject({
      kind: "dev",
      user: "alice-smith",
    });
    expect(resolveStage({ env: { USER: "Bob", USERNAME: "Alice" }, cwd: "/tmp" })).toMatchObject({ user: "bob" });
  });
});
