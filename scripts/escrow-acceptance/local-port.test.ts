import { afterEach, expect, test } from "bun:test";
import { localPort } from "./shared";

const name = "ESCROW_ACCEPTANCE_LOCAL_TEST_PORT";
afterEach(() => {
  delete process.env[name];
});

test("a local port override leaves room for its derived ports", () => {
  expect(localPort(name, 18999, 41)).toBe(18999);
  process.env[name] = "65494";
  expect(localPort(name, 18999, 41)).toBe(65494);
  process.env[name] = "65500";
  expect(() => localPort(name, 18999, 41)).toThrow(
    "must be between 1024 and 65494",
  );
});

test("a local port override that is not a plain port is refused", () => {
  for (const value of ["", "0x493e", "18731.5", " 18731", "80", "65536"]) {
    process.env[name] = value;
    expect(() => localPort(name, 18731)).toThrow();
  }
});
