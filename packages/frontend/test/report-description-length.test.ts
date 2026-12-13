// spec/security/intake.md, "A report body holds between 1 and 262,144 bytes and any other size creates nothing"
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { descriptionOf } from "../src/flows/security/reportFile.vibe";

describe("report description length", () => {
  it('accepts a description of 65,000 characters however wide its characters are (spec/security/intake.md, "A report body holds between 1 and 262,144 bytes and any other size creates nothing")', async () => {
    const wide = await Effect.runPromise(descriptionOf(new Blob(["\u{1F600}".repeat(65_000)])));
    expect([...wide].length).toBe(65_000);
    const plain = await Effect.runPromise(descriptionOf(new Blob(["  hello  "])));
    expect(plain).toBe("hello");
  });
});
