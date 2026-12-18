import { describe, expect, it } from "vitest";
import { copyText } from "../src/page/Build.tsx";

describe("copyText", () => {
  it("reports failure instead of throwing when clipboard is unavailable", async () => {
    const notes: string[] = [];
    await expect(copyText("cmd", "Command copied", undefined, (m) => { notes.push(m); })).resolves.toBe(false);
    expect(notes).toEqual(["Could not copy"]);
  });
  it("reports failure when the clipboard write rejects", async () => {
    const notes: string[] = [];
    const clipboard = { writeText: async () => { throw new Error("denied"); } };
    await expect(copyText("cmd", "Command copied", clipboard, (m) => { notes.push(m); })).resolves.toBe(false);
    expect(notes).toEqual(["Could not copy"]);
  });
  it("copies and reports success", async () => {
    const notes: string[] = [];
    const written: string[] = [];
    const clipboard = { writeText: async (t: string) => { written.push(t); } };
    await expect(copyText("cmd", "Command copied", clipboard, (m) => { notes.push(m); })).resolves.toBe(true);
    expect(written).toEqual(["cmd"]);
    expect(notes).toEqual(["Command copied"]);
  });
});
