// spec/settlement/directTransfers.md, "An identical import is a no-op and a contradicting one fails the whole import"
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { disclosureOptionsOf, disclosuresCommand } from "../src/programs/disclosures.vibe";

describe("disclosureOptionsOf", () => {
  it("a blank root, a flag as root value and repeated flags are refused", async () => {
    await expect(Effect.runPromise(disclosureOptionsOf(["--root", ""]))).rejects.toThrow();
    await expect(Effect.runPromise(disclosureOptionsOf(["--root", "--check"]))).rejects.toThrow();
    await expect(Effect.runPromise(disclosureOptionsOf(["--check", "--check"]))).rejects.toThrow();
    await expect(Effect.runPromise(disclosureOptionsOf(["--root", "a", "--root", "b"]))).rejects.toThrow();
    await expect(Effect.runPromise(disclosureOptionsOf(["--root", ".", "--root", "b"]))).rejects.toThrow();
    await expect(Effect.runPromise(disclosuresCommand(["--database", ""]))).rejects.toThrow();
    await expect(Effect.runPromise(disclosuresCommand(["--database", "a", "--database", "b"]))).rejects.toThrow();
  });
  it("still reads one check with a named root", async () => {
    expect(await Effect.runPromise(disclosureOptionsOf(["--check", "--root", "data"]))).toEqual({ check: true, root: "data" });
  });
});
