// spec/settlement/usdInvoices.md, "Story: Record off-chain USD invoices, funding gaps, vault links and refunds"
import { describe, expect, test } from "vitest";
import { usdInvoiceCommand } from "../src/commands/usdInvoice.ts";
import type { CliContext } from "../src/runner.ts";

const ctx: CliContext = { rootDir: ".", cwd: ".", json: false, io: { writeOut: () => undefined, writeErr: () => undefined } };

describe("usd-invoice project slug", () => {
  test("a project slug no project can have is refused before any request", async () => {
    for (const slug of ["eliza-", "a".repeat(44)]) {
      const result = await usdInvoiceCommand.execute(
        ["attributions", "--url", "http://127.0.0.1:9", "--project", slug],
        ctx,
      );
      expect(result).toMatchObject({ ok: false, exitCode: 2, message: "Pass a valid --project <slug>." });
    }
  });
});
