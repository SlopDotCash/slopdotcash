// spec/settlement/usdInvoices.md, "Story: Record off-chain USD invoices, funding gaps, vault links and refunds"; spec/settlement/usdInvoices.md, "Story: Expose only vault-funded invoices in public \"Funded by\" receipts"
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function createRecorder(): { readonly io: CliIo; readonly out: () => string } {
  const stdout: string[] = [];
  return {
    io: {
      writeOut: (text) => {
        stdout.push(text);
      },
      writeErr: () => undefined,
    },
    out: () => stdout.join(""),
  };
}

describe("usd-invoice inapplicable flag validation", () => {
  test("refuses flags that do not apply to the subcommand instead of silently discarding them", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-usd-invoice-flags-"));
    const savedCookie = process.env.SLOP_OPERATOR_COOKIE;
    delete process.env.SLOP_OPERATOR_COOKIE;
    try {
      for (const [argv, error] of [
        [["usd-invoice", "list", "--payment-ref", "secret-ref", "--json"], "--payment-ref does not apply to the list subcommand."],
        [["usd-invoice", "attributions", "--project", "demo", "--cookie", "slop_session=x", "--json"], "--cookie does not apply to the attributions subcommand."],
        [["usd-invoice", "inspect", "--id", "7", "--status", "issued", "--json"], "--status does not apply to the inspect subcommand."],
        [["usd-invoice", "void", "--id", "7", "--amount-cents", "100", "--json"], "--amount-cents does not apply to the void subcommand."],
        [["usd-invoice", "issue", "--tx-id", "abc", "--json"], "--tx-id does not apply to the issue subcommand."],
        [["usd-invoice", "record-payment", "--id", "7", "--refund-ref", "r", "--json"], "--refund-ref does not apply to the record-payment subcommand."],
      ] as const) {
        const rec = createRecorder();
        expect(
          await runCli({
            argv: [...argv],
            commands,
            rootDir: scratch,
            cwd: scratch,
            io: rec.io,
          }),
        ).toBe(2);
        expect(JSON.parse(rec.out()) as unknown).toEqual({
          ok: false,
          command: "usd-invoice",
          error,
        });
      }

      const applicable = createRecorder();
      expect(
        await runCli({
          argv: ["usd-invoice", "list", "--status", "issued", "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: applicable.io,
        }),
      ).toBe(2);
      expect(JSON.parse(applicable.out()) as unknown).toEqual({
        ok: false,
        command: "usd-invoice",
        error: "Pass --cookie <session-cookie> or set SLOP_OPERATOR_COOKIE for operator USD invoice commands.",
      });
    } finally {
      if (savedCookie === undefined) delete process.env.SLOP_OPERATOR_COOKIE;
      else process.env.SLOP_OPERATOR_COOKIE = savedCookie;
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
