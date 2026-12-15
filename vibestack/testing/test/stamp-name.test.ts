import { describe, expect, it } from "vitest";
import { decodeStamps, encodeStamps } from "../../toolchain.ts";

describe("grouped file stamps", () => {
  it("refuses an entry name that climbs out of its directory", () => {
    expect(decodeStamps([["/project", [["../outside.txt", "1:2:3:4:5"]]]])).toBeUndefined();
    expect(decodeStamps([["/project", [["sub/file.txt", "1:2:3:4:5"]]]])).toBeUndefined();
    expect(decodeStamps([["", [["file.txt", "1:2:3:4:5"]]]])).toBeUndefined();
    expect(decodeStamps(encodeStamps([["/project/file.txt", "1:2:3:4:5"]]))).toEqual([["/project/file.txt", "1:2:3:4:5"]]);
  });
});
