// spec/settlement/vaultDeposits.md, "A funders read that names a listed deposit continues the list after it"
import { describe, expect, it } from "vitest";
import { depositCursorOf } from "../src/public/deposits.vibe";

const signature = "2Ana1pUpv2ZbMVkwF5FXapYeBEjdxDatLn7nvJkhgTSXbs59SyZSx866bXirPgj8QQVB57uxHJBG1YFvkRbFj4T";
const query = (before: string) => new URLSearchParams({ before });

describe("depositCursorOf", () => {
  it("names the listed EVM deposit in any hex case, and only on its own network family", () => {
    const lower = `0x${"ab".repeat(32)}`;
    expect(depositCursorOf(query(`base-mainnet:${lower}:3`))).toEqual({ network: "base-mainnet", transaction: lower, eventIndex: 3 });
    expect(depositCursorOf(query(`base-mainnet:0x${"AB".repeat(32)}:3`))).toEqual({ network: "base-mainnet", transaction: lower, eventIndex: 3 });
    expect(depositCursorOf(query(`solana-mainnet:${signature}:0`))).toEqual({ network: "solana-mainnet", transaction: signature, eventIndex: 0 });
    expect(depositCursorOf(query(`solana-mainnet:${lower}:0`))).toBeUndefined();
    expect(depositCursorOf(query(`base-mainnet:${signature}:0`))).toBeUndefined();
  });
});
