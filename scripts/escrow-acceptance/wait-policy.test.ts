import { afterEach, expect, test } from "bun:test";
import { waitPolicy } from "./shared";

const names = [
  "ESCROW_ACCEPTANCE_MAX_WAIT_SECONDS",
  "ESCROW_ACCEPTANCE_POLL_SECONDS",
] as const;
const saved = names.map((name) => process.env[name]);

afterEach(() => {
  names.forEach((name, index) => {
    if (saved[index] === undefined) delete process.env[name];
    else process.env[name] = saved[index];
  });
});

test("wait policy defaults and decimal overrides", () => {
  delete process.env.ESCROW_ACCEPTANCE_MAX_WAIT_SECONDS;
  delete process.env.ESCROW_ACCEPTANCE_POLL_SECONDS;
  expect(waitPolicy()).toEqual({ maxWaitMs: 600_000, pollMs: 15_000 });
  process.env.ESCROW_ACCEPTANCE_MAX_WAIT_SECONDS = "0";
  process.env.ESCROW_ACCEPTANCE_POLL_SECONDS = "1";
  expect(waitPolicy()).toEqual({ maxWaitMs: 0, pollMs: 1_000 });
});

test("wait policy refuses empty and non-decimal overrides", () => {
  for (const value of ["", " ", "0x10", "1e2", "+15", " 15", "15.0"]) {
    process.env.ESCROW_ACCEPTANCE_MAX_WAIT_SECONDS = value;
    delete process.env.ESCROW_ACCEPTANCE_POLL_SECONDS;
    expect(() => waitPolicy()).toThrow(
      "ESCROW_ACCEPTANCE_MAX_WAIT_SECONDS must be an integer",
    );
    delete process.env.ESCROW_ACCEPTANCE_MAX_WAIT_SECONDS;
    process.env.ESCROW_ACCEPTANCE_POLL_SECONDS = value;
    expect(() => waitPolicy()).toThrow(
      "ESCROW_ACCEPTANCE_POLL_SECONDS must be a positive integer",
    );
  }
  process.env.ESCROW_ACCEPTANCE_POLL_SECONDS = "0";
  expect(() => waitPolicy()).toThrow(
    "ESCROW_ACCEPTANCE_POLL_SECONDS must be a positive integer",
  );
});
