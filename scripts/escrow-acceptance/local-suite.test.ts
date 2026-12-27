import { expect, test } from "bun:test";
import { assertSingleLocalSuite } from "./shared";

test("a second --suite flag is refused before any proof runs", () => {
  expect(() =>
    assertSingleLocalSuite([
      "base-sepolia",
      "--suite",
      "extended",
      "--suite",
      "section-21",
    ]),
  ).toThrow("--suite may be given only once");
  expect(() =>
    assertSingleLocalSuite(["base-sepolia", "--suite", "extended"]),
  ).not.toThrow();
  expect(() => assertSingleLocalSuite(["base-sepolia"])).not.toThrow();
});
