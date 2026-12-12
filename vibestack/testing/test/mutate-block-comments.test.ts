import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { mutateSpec } from "../../mutate.ts";

it.concurrent("mutateSpec reads conjuncts past Quint block comments", async () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-mutate-comment-test-"));
  try {
    const specFile = path.join(scratch, "wallet.md");
    fs.writeFileSync(specFile, [
      "# Wallet",
      "",
      "## Operations",
      "",
      "### Withdraw with block comments in the guard",
      "",
      "```quint",
      "type Wallet = { balance: int }",
      "pure val initial: Wallet = { balance: 10 }",
      "pure val amountValues = Set(-2, 0, 3, 5, 12)",
      "/*",
      "pure def canWithdraw(w: Wallet, amount: int): bool = true",
      "*/",
      "pure def canWithdraw(w: Wallet, amount: int): bool = amount > 0 and /* fees, taxes and charges */ w.balance >= amount and w.balance >= 0",
      "pure def withdraw(w: Wallet, amount: int): Wallet = { balance: w.balance - amount }",
      "pure def alwaysNonNeg(w: Wallet): bool = and { w.balance >= 0, /* floor, with margin */ w.balance >= -10 }",
      "```",
      "",
    ].join("\n"));

    const res = await mutateSpec(specFile, { samples: 500, steps: 10 });
    const guardMutants = res.mutants.filter((m) => m.kind === "guard" && m.def === "canWithdraw");
    expect(guardMutants.map((m) => m.expr)).toEqual(["amount > 0", "w.balance >= amount", "w.balance >= 0"]);
    expect(guardMutants.find((m) => m.expr.includes("w.balance >= amount"))?.status).toBe("killed");
    expect(guardMutants.find((m) => m.expr.includes("w.balance >= 0"))?.status).toBe("survived");

    const invMutants = res.mutants.filter((m) => m.kind === "invariant" && m.def === "alwaysNonNeg");
    expect(invMutants.map((m) => m.expr)).toEqual(["w.balance >= 0", "w.balance >= -10"]);
    expect(invMutants.find((m) => m.expr.includes("w.balance >= -10"))?.status).toBe("survived");
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}, 180_000);
