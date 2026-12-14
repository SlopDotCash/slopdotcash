// spec/points/ingestion.md, "A multi-part leaderboard is read as one content-addressed generation"
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { boundedFile } from "../src/snapshot/files.vibe";

const citation = `spec/points/ingestion.md, "A multi-part leaderboard is read as one content-addressed generation"`;

describe("boundedFile", () => {
  it(`refuses a bound that is not a whole number of bytes (${citation})`, async () => {
    await expect(Effect.runPromise(boundedFile("snapshot.json", Number.NaN))).rejects.toThrow();
    await expect(Effect.runPromise(boundedFile("snapshot.json", -1))).rejects.toThrow();
    await expect(Effect.runPromise(boundedFile("snapshot.json", 1.5))).rejects.toThrow();
  });
});
