import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ListedRepository } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ListedRepository);
const bad = ["", " ", " named", "named "];

it("reads a listed repository naming its id and aliases", () => {
  expect(Result.isSuccess(decode({ id: "123456", aliases: ["slopdotcash"] }))).toBe(true);
  expect(Result.isSuccess(decode({ id: "123456" }))).toBe(true);
});
it("refuses a listed repository naming no id or alias, or a padded one", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode({ id: value }))).toBe(false);
    expect(Result.isSuccess(decode({ id: "123456", aliases: [value] }))).toBe(false);
  }
});
