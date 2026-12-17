import { describe, expect, it } from "vitest";
import { rewriteSolanaLibRs } from "../../gen/solana.ts";

describe("rewriteSolanaLibRs", () => {
  it("removes the cfg line guarding a kinds module with the module", () => {
    const out = rewriteSolanaLibRs('#[cfg(feature = "std")]\npub mod foo_kinds;\npub mod bar;\n', ["foo"]);
    expect(out).not.toContain('#[cfg(feature = "std")]');
    expect(out).toContain("pub mod bar;");
    expect(out).toContain("pub mod foo_spec;");
  });
  it("keeps a cfg line guarding a kept module", () => {
    const out = rewriteSolanaLibRs('#[cfg(feature = "std")]\npub mod bar;\n', []);
    expect(out).toContain('#[cfg(feature = "std")]\npub mod bar;');
  });
});
