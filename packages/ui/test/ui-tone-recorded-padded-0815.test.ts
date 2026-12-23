// spec/designSystem/index.md, "Each tone is a role that is readable as text"
import { describe, expect, it } from "vitest";
import { toneFor, tones } from "../src/lib/tone.ts";

describe("tone recording spelling", () => {
  it("names a padded tone the same as an ordinary one", () => {
    expect(toneFor(" positive ")).toEqual(tones.Positive);
    expect(toneFor("CAUTION")).toEqual(tones.Caution);
    expect(toneFor(" notice ")).toEqual(tones.Notice);
  });

  it("still names an ordinary tone as before", () => {
    expect(toneFor("Neutral")).toEqual(tones.Neutral);
    expect(toneFor("mystery")).toBeUndefined();
    expect(toneFor("")).toBeUndefined();
  });
});
