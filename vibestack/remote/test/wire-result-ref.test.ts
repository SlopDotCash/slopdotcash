import { describe, expect, it } from "vitest";
import { decodeFromBox } from "../wire.ts";

const sha = "a".repeat(40);
describe("decodeFromBox result ref", () => {
  it("rejects refs outside refs/vs/", () => {
    expect(() => decodeFromBox(JSON.stringify({ n: 1, t: "result", base: sha, result: sha, ref: "refs/heads/main" }))).toThrow();
    expect(decodeFromBox(JSON.stringify({ n: 1, t: "result", base: sha, result: sha, ref: "refs/vs/job/result" }))).toMatchObject({ n: 1 });
  });
});
