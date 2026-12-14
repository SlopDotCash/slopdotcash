// spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"
import { describe, expect, it } from "vitest";
import { routeBindingError } from "../src/kernels/jupiterPolicy.ts";

const expected = {
  wallet: "wallet",
  source: "source",
  destination: "destination",
  inputMint: "input-mint",
  outputMint: "output-mint",
  inputProgram: "input-program",
  outputProgram: "output-program",
  program: "program",
};
const valid = [
  { name: "user_transfer_authority", value: "wallet" },
  { name: "user_source_token_account", value: "source" },
  { name: "user_destination_token_account", value: "destination" },
  { name: "destination_mint", value: "output-mint" },
];

describe("routeBindingError duplicate bindings", () => {
  it("refuses a foreign account hidden before the reviewed binding of the same role", () => {
    expect(routeBindingError([{ name: "user_transfer_authority", value: "foreign" }, ...valid], expected, false)).toBe(
      "Jupiter route names one account role with two different accounts",
    );
    expect(routeBindingError([...valid, { name: "destination_mint", value: "foreign-mint" }], expected, false)).toBe(
      "Jupiter route names one account role with two different accounts",
    );
  });

  it("keeps a repeated binding that names the same account", () => {
    expect(routeBindingError([{ name: "user_transfer_authority", value: "wallet" }, ...valid], expected, false)).toBe("");
    expect(routeBindingError(valid, expected, false)).toBe("");
  });
});
