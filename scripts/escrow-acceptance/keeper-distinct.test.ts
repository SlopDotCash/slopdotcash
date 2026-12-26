import { expect, test } from "bun:test";
import { assertKeeperDistinct } from "./evm";

const roles = {
  registrar: "0x1000000000000000000000000000000000000001",
  owner: "0x2000000000000000000000000000000000000002",
  relayer: "0x3000000000000000000000000000000000000003",
  feeRecipient: "0x4000000000000000000000000000000000000004",
};

test("a keeper key that is another role is refused, in any case", () => {
  expect(() => assertKeeperDistinct(roles.registrar, roles)).toThrow(
    "keeper gas wallet must hold no other role",
  );
  expect(() =>
    assertKeeperDistinct(roles.feeRecipient.toUpperCase().replace("0X", "0x"), roles),
  ).toThrow("feeRecipient");
});

test("the relayer key and a dedicated keeper key are allowed", () => {
  expect(() => assertKeeperDistinct(roles.relayer, roles)).not.toThrow();
  expect(() =>
    assertKeeperDistinct("0x5000000000000000000000000000000000000005", roles),
  ).not.toThrow();
});
