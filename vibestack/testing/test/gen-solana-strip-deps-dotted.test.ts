import { describe, expect, it } from "vitest";
import { stripOptionalServerDeps } from "../../gen/solana.ts";

describe("stripOptionalServerDeps", () => {
  it("keeps a feature named after a commented [features] header and drops dotted deps", () => {
    const toml = ["[dependencies]", "tokio.workspace = true", "serde = \"1\"", "", "[features] # optional server", "tokio = [\"dep:tokio\"]", "default = []"].join("\n");
    const out = stripOptionalServerDeps(toml);
    expect(out).not.toContain("tokio.workspace");
    expect(out).toContain("tokio = []");
    expect(out).toContain('serde = "1"');
  });
});
