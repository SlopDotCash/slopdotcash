import { expect, test } from "bun:test";
import { hasStraggler } from "./upgrade-qualification";

test("a checksummed straggler from an older plan matches the created vault", () => {
  const stragglers = ["0xAbC0000000000000000000000000000000000001"];
  expect(hasStraggler(stragglers, "0xabc0000000000000000000000000000000000001")).toBe(true);
  expect(hasStraggler(stragglers, "0xabc0000000000000000000000000000000000002")).toBe(false);
  expect(hasStraggler([], stragglers[0])).toBe(false);
});
