// spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"
import { describe, expect, it } from "vitest";
import { routeBindingError, routeValue, validRole } from "../src/kernels/jupiterPolicy.ts";

const expected = {
  wallet: "wallet", source: "source", destination: "destination",
  inputMint: "inMint", outputMint: "outMint",
  inputProgram: "inProgram", outputProgram: "outProgram", program: "program",
};
const bindings = [
  { name: "user_transfer_authority", value: "wallet" },
  { name: "user_source_token_account", value: "source" },
  { name: "user_destination_token_account", value: "destination" },
  { name: "destination_mint", value: "outMint" },
];

describe("Jupiter route recording spelling", () => {
  it("names a padded Jupiter route the same as an ordinary one", () => {
    const padded = bindings.map((b) => ({ name: " " + b.name.toUpperCase() + " ", value: " " + b.value + " " }));
    expect(routeValue(padded, "user_transfer_authority")).toBe("wallet");
    expect(routeBindingError(padded, expected, false)).toBe("");
    expect(validRole({ name: "authority", writable: false, signer: false, optional: false }, 0, [" "], 1, 0, 1, 0, 0)).toBe(false);
  });

  it("still names an ordinary Jupiter route as before", () => {
    expect(routeBindingError(bindings, expected, false)).toBe("");
    expect(routeBindingError([...bindings, { name: "platform_fee_account", value: "foreign" }], expected, false))
      .toBe("Jupiter route platform_fee_account differs from the reviewed swap");
    expect(validRole({ name: "authority", writable: false, signer: false, optional: false }, 0, ["key"], 1, 0, 1, 0, 0)).toBe(true);
  });
});
