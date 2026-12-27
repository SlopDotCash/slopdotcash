import { expect, test } from "bun:test";
import { acceptanceAssets } from "./shared";

const a = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const b = "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";

test("a repeated asset is refused, in any case or spacing", () => {
  expect(() => acceptanceAssets(`${a},${b}, ${a.toUpperCase().replace("0X", "0x")}`)).toThrow(
    "lists an asset more than once",
  );
});

test("distinct assets are lower-cased and kept in order", () => {
  expect(acceptanceAssets(` ${b.toUpperCase().replace("0X", "0x")} , ${a}`)).toEqual([b, a]);
  expect(() => acceptanceAssets(`${a},`)).toThrow("must be EVM addresses");
});
