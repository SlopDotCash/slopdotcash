// spec/settlement/solanaVaultDeposits.md, "A run reads newest first below the interval it resumes and above the covered position"
import { describe, expect, it } from "vitest";
import { DEPOSIT_TAGS, depositInstruction } from "../src/deposits/decode.ts";

const tag = Uint8Array.from((DEPOSIT_TAGS[0] ?? "").match(/../gu) ?? [], (pair) => Number.parseInt(pair, 16));
const amount = new Uint8Array([5, 0, 0, 0, 0, 0, 0, 0]);
const exact = new Uint8Array([...tag, ...amount]);

function read(data: Uint8Array, account: string) {
  return depositInstruction(
    { program: "program", accounts: ["depositor", account], data } as never,
    "program" as never,
    "project" as never,
  );
}

describe("depositInstruction", () => {
  it("decodes an exact deposit as before", () => {
    expect(read(exact, "project")).toEqual({ kind: "decoded", value: { index: 0, depositor: "depositor", amount: 5n } });
  });

  it("refuses trailing or short data to this project", () => {
    expect(read(new Uint8Array([...exact, 1]), "project")).toEqual({ kind: "malformed", issue: "Unexpected deposit instruction" });
    expect(read(exact.slice(0, 15), "project")).toEqual({ kind: "malformed", issue: "Unexpected deposit instruction" });
  });

  it("ignores another project's deposit whatever its data length", () => {
    expect(read(exact, "other")).toEqual({ kind: "decoded", value: undefined });
    expect(read(new Uint8Array([...exact, 1]), "other")).toEqual({ kind: "decoded", value: undefined });
    expect(read(exact.slice(0, 15), "other")).toEqual({ kind: "decoded", value: undefined });
  });
});
