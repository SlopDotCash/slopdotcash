// spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"
import { describe, expect, it } from "vitest";
import { routeBindingError } from "../src/kernels/jupiterPolicy.ts";

const expected = { wallet: "WALLET", source: "SOURCE", destination: "DEST", inputMint: "IN", outputMint: "OUT", inputProgram: "INP", outputProgram: "OUTP", program: "PROG" };
const base = [
  { name: "user_transfer_authority", value: "WALLET" },
  { name: "user_source_token_account", value: "SOURCE" },
  { name: "user_destination_token_account", value: "DEST" },
  { name: "destination_mint", value: "OUT" },
];

describe("routeBindingError duplicate bindings", () => {
  it("refuses a route naming one binding twice, even when the last value matches", () => {
    // last-wins lookup would see DEST; the earlier foreign destination must not hide behind it
    const bindings = [...base.slice(0, 2), { name: "user_destination_token_account", value: "FOREIGN" }, ...base.slice(2)];
    expect(routeBindingError(bindings, expected, false)).not.toBe("");
  });
  it("keeps a route naming each binding once unchanged", () => {
    expect(routeBindingError(base, expected, false)).toBe("");
  });
});
