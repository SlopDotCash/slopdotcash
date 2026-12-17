import { expect, it } from "vitest";
import { joinStderr } from "../ssh.ts";

it("decodes a UTF-8 character split across stderr chunks", () => {
  const bytes = Buffer.from("failed: \u20ac\n", "utf8");
  const split = bytes.indexOf(0xe2) + 1;
  expect(joinStderr([bytes.subarray(0, split), bytes.subarray(split)])).toBe("failed: \u20ac\n");
});
