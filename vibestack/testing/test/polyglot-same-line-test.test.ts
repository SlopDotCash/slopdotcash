import { expect, it } from "vitest";
import { parsePolyglotTestFunctions } from "../check.ts";

it("finds Swift, Kotlin, and Rust tests declared on the attribute line", () => {
  expect(parsePolyglotTestFunctions(["@Test func adds() {}", "@Test", "func subtracts() {}"], ".swift").map((fn) => fn.name)).toEqual(["adds", "subtracts"]);
  expect(parsePolyglotTestFunctions(["@Test fun adds() {}", "@Test fun `adds two numbers`() {}"], ".kt").map((fn) => fn.name)).toEqual(["adds", "`adds two numbers`"]);
  expect(parsePolyglotTestFunctions(["#[test] fn adds() {}", "#[test]", "fn subtracts() {}"], ".rs").map((fn) => fn.name)).toEqual(["adds", "subtracts"]);
});
