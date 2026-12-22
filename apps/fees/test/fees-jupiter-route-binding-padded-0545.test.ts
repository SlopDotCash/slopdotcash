// spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"
import { describe, expect, it } from "vitest";
import { routeBindingError, routeValue, validRole } from "../src/kernels/jupiterPolicy.ts";

const expected = {
  wallet: "wallet-a", source: "source-a", destination: "destination-a",
  inputMint: "mint-in", outputMint: "mint-out",
  inputProgram: "program-in", outputProgram: "program-out", program: "program-a",
};
const bindings = [
  { name: "user_transfer_authority", value: "wallet-a" },
  { name: "user_source_token_account", value: "source-a" },
  { name: "user_destination_token_account", value: "destination-a" },
  { name: "destination_mint", value: "mint-out" },
];

describe("Jupiter route binding recording spelling", () => {
  it("names a padded route binding the same as an ordinary one", () => {
    const padded = bindings.map((binding) => ({ name: ` ${binding.name.toUpperCase()} `, value: ` ${binding.value} ` }));
    expect(routeValue(padded, " destination_mint ")).toBe("mint-out");
    expect(routeBindingError(padded, { ...expected, wallet: " wallet-a " }, false)).toBe("");
    expect(validRole({ name: "authority", writable: false, signer: false, optional: false }, 0, ["   "], 1, 0, 1, 0, 0)).toBe(false);
  });

  it("still names an ordinary route binding as before", () => {
    expect(routeValue(bindings, "destination_mint")).toBe("mint-out");
    expect(routeBindingError(bindings, expected, false)).toBe("");
    expect(routeBindingError(bindings, { ...expected, wallet: "wallet-b" }, false)).not.toBe("");
    expect(validRole({ name: "authority", writable: false, signer: false, optional: false }, 0, ["wallet-a"], 1, 0, 1, 0, 0)).toBe(true);
  });
});
