import { describe, expect, it } from "vitest";
import { declined } from "../../action.ts";

const ran = (stderr: string) => ({ ok: false, status: 1, out: "", stderr, files: {} });

describe("declined", () => {
  it("counts an ERROR refusal as one LemmaScript will repeat", () => {
    expect(declined(ran("ERROR: unknown name\n"))).toBe(true);
    expect(declined(ran("WARNING: unknown name\n"))).toBe(true);
    expect(declined(ran("ERROR: EACCES: permission denied\n"))).toBe(false);
    expect(declined(ran("could not run `git diff`\n"))).toBe(false);
  });
});
