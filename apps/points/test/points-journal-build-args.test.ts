// spec/points/journal.md, "A batch records the collection mode that produced it, and payout readers take only strict batches"
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { journalBuildArguments } from "../src/programs/journal.vibe";

describe("journalBuildArguments", () => {
  it("blank paths and repeated flags are refused instead of silently winning", async () => {
    await expect(Effect.runPromise(journalBuildArguments(["", "out", "snap.json"]))).rejects.toThrow();
    await expect(Effect.runPromise(journalBuildArguments(["reg.json", " ", "snap.json"]))).rejects.toThrow();
    await expect(Effect.runPromise(journalBuildArguments(["reg.json", "out", "snap.json", "--online", "--online"]))).rejects.toThrow();
    await expect(Effect.runPromise(journalBuildArguments(["reg.json", "out", "snap.json", "--environment", "staging", "--environment", "production"]))).rejects.toThrow();
  });
  it("still reads one named build", async () => {
    const args = await Effect.runPromise(journalBuildArguments(["reg.json", "out", "snap.json", "--environment", "staging"]));
    expect(args.environment).toBe("Staging");
    expect(args.online).toBe(false);
  });
});
