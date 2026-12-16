// spec/contracts/solanaPrize.md, "Each stager writes its own list, and every staged entry has a positive actor and gross and a source above the one before"
import { describe, expect, it } from "vitest";
import { stageEntries } from "../src/chain/solana/prize/instructions.ts";
const at = { program: "11111111111111111111111111111111", staging: () => "11111111111111111111111111111111" } as never;
const entry = (digit: string) => ({ actorId: 1n, gross: 1n, sourceDigest: `0x${digit.repeat(64)}` as never });
const stage = (entries: ReadonlyArray<ReturnType<typeof entry>>) => stageEntries(at, { stager: "11111111111111111111111111111111" as never, prize: "11111111111111111111111111111111" as never, entries });
describe("staged source order", () => {
  it("a source not above the one before refuses", () => {
    expect(stage([entry("2"), entry("1")]).kind).toBe("refused");
    expect(stage([entry("1"), entry("1")]).kind).toBe("refused");
  });
  it("rising sources still stage", () => {
    expect(stage([entry("1"), entry("2")]).kind).toBe("built");
  });
});
