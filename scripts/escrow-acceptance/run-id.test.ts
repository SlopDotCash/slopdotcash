import { expect, test } from "bun:test";
import { acceptanceRunId } from "./shared";

test("an empty run id is refused instead of deriving the same project ids", () => {
  expect(acceptanceRunId(undefined)).toBeUndefined();
  expect(acceptanceRunId("run-2026-12-20")).toBe("run-2026-12-20");
  for (const value of ["", " ", "run 1", " run-1"])
    expect(() => acceptanceRunId(value)).toThrow(
      "ESCROW_ACCEPTANCE_RUN_ID must be a non-empty id",
    );
});
