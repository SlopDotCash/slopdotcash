import { describe, expect, it } from "vitest";
import { changes } from "../src/testing/github/diff.ts";
const bytes = (text: string) => new TextEncoder().encode(text);
describe("diff small rename", () => {
  it("a small renamed file with an added line still reads as renamed", () => {
    const result = changes(
      new Map([["old.txt", bytes("one\ntwo\n")]]),
      new Map([["new.txt", bytes("one\ntwo\nthree\n")]]),
    );
    expect(result).toHaveLength(1);
    expect(result[0]?.status).toBe("renamed");
    expect(result[0]?.previous_filename).toBe("old.txt");
  });
});
