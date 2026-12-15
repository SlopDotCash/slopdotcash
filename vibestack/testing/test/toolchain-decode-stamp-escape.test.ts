import { describe, expect, it } from "vitest";
import { decodeStamps } from "../../toolchain.ts";

describe("decodeStamps", () => {
  it("refuses a grouped name that climbs out of its directory", () => {
    expect(decodeStamps([["/work", [["../secret", "1:2:3:4:5"]]]])).toBeUndefined();
    expect(decodeStamps([["/work", [["a/b", "1:2:3:4:5"]]]])).toBeUndefined();
    expect(decodeStamps([["/work", [["file.ts", "1:2:3:4:5"]]]])).toEqual([["/work/file.ts", "1:2:3:4:5"]]);
  });
});
