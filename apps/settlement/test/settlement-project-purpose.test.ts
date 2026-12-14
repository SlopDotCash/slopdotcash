// spec/contracts/solanaEscrow.md, "The owner creates a token or native project with the Config's identity authority and fee recipient"
import { describe, expect, it } from "vitest";
import { projectAddress } from "../src/chain/solana/pda.ts";

const program = "11111111111111111111111111111111" as never;
const owner = "11111111111111111111111111111112" as never;
const projectId = "00".repeat(32) as never;

describe("solana project address", () => {
  it("never derives an unknown purpose as the ordinary project", () => {
    const ordinary = projectAddress(program, owner, projectId, "Ordinary");
    expect(projectAddress(program, owner, projectId, "Bounty")).not.toBe(ordinary);
    expect(projectAddress(program, owner, projectId, "unknown" as never)).not.toBe(ordinary);
    expect(projectAddress(program, owner, projectId, "Ordinary")).toBe(ordinary);
  });
});
