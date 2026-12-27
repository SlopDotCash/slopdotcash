import { expect, test } from "bun:test";
import { waitPolicy } from "./shared";

test("a wait variable that is not plain decimal seconds is refused, not coerced", () => {
  const saved = { ...process.env };
  try {
    delete process.env.ESCROW_ACCEPTANCE_MAX_WAIT_SECONDS;
    delete process.env.ESCROW_ACCEPTANCE_POLL_SECONDS;
    expect(waitPolicy()).toEqual({ maxWaitMs: 600_000, pollMs: 15_000 });
    // Number("") === 0: a set-but-empty variable used to mean "do not wait".
    process.env.ESCROW_ACCEPTANCE_MAX_WAIT_SECONDS = "";
    expect(() => waitPolicy()).toThrow("ESCROW_ACCEPTANCE_MAX_WAIT_SECONDS");
    process.env.ESCROW_ACCEPTANCE_MAX_WAIT_SECONDS = "0x10";
    expect(() => waitPolicy()).toThrow("ESCROW_ACCEPTANCE_MAX_WAIT_SECONDS");
    process.env.ESCROW_ACCEPTANCE_MAX_WAIT_SECONDS = "1e2";
    expect(() => waitPolicy()).toThrow("ESCROW_ACCEPTANCE_MAX_WAIT_SECONDS");
    process.env.ESCROW_ACCEPTANCE_MAX_WAIT_SECONDS = "120";
    process.env.ESCROW_ACCEPTANCE_POLL_SECONDS = " 15 ";
    expect(() => waitPolicy()).toThrow("ESCROW_ACCEPTANCE_POLL_SECONDS");
    process.env.ESCROW_ACCEPTANCE_POLL_SECONDS = "5";
    expect(waitPolicy()).toEqual({ maxWaitMs: 120_000, pollMs: 5_000 });
  } finally {
    process.env = saved;
  }
});
