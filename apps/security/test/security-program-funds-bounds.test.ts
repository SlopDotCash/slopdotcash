// spec/security/program.md, "Funding state comes only from a fresh finalized bounty-vault snapshot"; spec/security/bounty.md, "A vault reservation needs a fresh finalized snapshot that still covers the award"
import { sql } from "@repo/platform/d1";
import { type ProgramFundsRead, type ProgramFundsView, type ProgramTerms, SecurityProgramFunds } from "@repo/ports/security";
import { Effect, Layer } from "effect";
import { describe, expect, it } from "vitest";
import { programFunds, programFundsOf } from "../src/program/funds.vibe";

const USDC_BASE = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const FOREIGN_ASSET = "0x1111111111111111111111111111111111111111";
const NOW_ISO = "2026-12-14T08:00:00.000Z";

const baseTermsInput = {
  version: "1",
  status: "open",
  amount: { currency: "USDC", decimals: 6, network: "base", grossMinor: "1000000" },
  settlement: {
    deployments: [
      { network: "base-mainnet", vault: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", asset: USDC_BASE },
    ],
  },
};

const validProgramTerms: ProgramTerms = {
  amount: { currency: "USDC", decimals: 6, network: "base" },
  deployments: [
    { network: "base-mainnet", vault: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", asset: USDC_BASE },
  ],
};

function validFundsView(overrides: Partial<ProgramFundsView> = {}): ProgramFundsView {
  return {
    currency: "USDC",
    decimals: 6,
    network: "base",
    freeMinor: "5000000",
    availableMinor: "3000000",
    snapshotAt: NOW_ISO,
    assetAddress: USDC_BASE,
    deploymentNetwork: "base-mainnet",
    ...overrides,
  };
}

function withFundsProvider(read: SecurityProgramFunds.Shape["read"]) {
  return Layer.succeed(SecurityProgramFunds, { read });
}

describe("Funding state comes only from a fresh finalized bounty-vault snapshot", () => {
  it("refuses incompatible vault assets in programFunds instead of forging offer asset compatibility", async () => {
    const mismatchedViews: ReadonlyArray<ProgramFundsView> = [
      validFundsView({ assetAddress: FOREIGN_ASSET }),
      validFundsView({ currency: "USDG", deploymentNetwork: "robinhood-mainnet", network: "robinhood" }),
      validFundsView({ decimals: 18 }),
      validFundsView({ deploymentNetwork: "ethereum-sepolia", network: "ethereum" }),
    ];

    for (const view of mismatchedViews) {
      const result = await Effect.runPromise(
        programFunds("proj-1", baseTermsInput).pipe(
          Effect.provide(withFundsProvider(() => Effect.succeed({ funds: view, guards: [] }))),
        ),
      );
      expect(result.snapshot.finalized).toBe(false);
      expect(result.snapshot.asset).toBe("");
      expect(result.snapshot.observedAt).toBe(0);
      expect(result.observedAt).toBeUndefined();
    }

    const matched = await Effect.runPromise(
      programFunds("proj-1", baseTermsInput).pipe(
        Effect.provide(withFundsProvider(() => Effect.succeed({ funds: validFundsView(), guards: [] }))),
      ),
    );
    expect(matched.snapshot.finalized).toBe(true);
    expect(matched.snapshot.asset).toBe("USDC");
    expect(matched.snapshot.observedAt).toBe(Date.parse(NOW_ISO));
    expect(matched.observedAt).toBe(NOW_ISO);
  });

  it("rejects malformed timestamps, non-canonical amounts, inverted available/free balances, and corrupt provider records", async () => {
    const corruptViews: ReadonlyArray<unknown> = [
      validFundsView({ snapshotAt: "not-a-date" }),
      validFundsView({ snapshotAt: "2026-02-30T00:00:00.000Z" }),
      validFundsView({ snapshotAt: "1969-12-31T23:59:59.000Z" }),
      validFundsView({ snapshotAt: "2026-12-14T08:00:00+02:00" }),
      validFundsView({ availableMinor: "-100" }),
      validFundsView({ availableMinor: "abc" }),
      validFundsView({ availableMinor: "00100" }),
      validFundsView({ freeMinor: "100", availableMinor: "200" }),
      validFundsView({ decimals: -1 }),
      validFundsView({ decimals: 6.5 }),
      validFundsView({ currency: " USDC " }),
      Object.create(validFundsView()),
      (() => {
        const hostile = {};
        Object.defineProperty(hostile, "snapshotAt", {
          enumerable: true,
          get() {
            throw new Error("getter boom");
          },
        });
        return hostile;
      })(),
    ];

    for (const view of corruptViews) {
      const read = await Effect.runPromise(
        programFundsOf("proj-1", validProgramTerms).pipe(
          Effect.provide(withFundsProvider(() => Effect.succeed({ funds: view as ProgramFundsView, guards: [sql`1`] }))),
        ),
      );
      expect(read.funds).toBeUndefined();
      expect(read.guards).toEqual([]);

      const snapshot = await Effect.runPromise(
        programFunds("proj-1", baseTermsInput).pipe(
          Effect.provide(withFundsProvider(() => Effect.succeed({ funds: view as ProgramFundsView, guards: [] }))),
        ),
      );
      expect(snapshot.snapshot.finalized).toBe(false);
      expect(snapshot.observedAt).toBeUndefined();
    }

    const sparseGuards = new Array(1);
    const badReads: ReadonlyArray<unknown> = [
      null,
      "bad",
      Object.create({ funds: validFundsView(), guards: [] }),
      { funds: validFundsView(), guards: "not-an-array" },
      { funds: validFundsView(), guards: sparseGuards },
      { funds: validFundsView(), guards: [null] },
    ];
    for (const raw of badReads) {
      const read = await Effect.runPromise(
        programFundsOf("proj-1", validProgramTerms).pipe(
          Effect.provide(withFundsProvider(() => Effect.succeed(raw as ProgramFundsRead))),
        ),
      );
      expect(read.funds).toBeUndefined();
      expect(read.guards).toEqual([]);
    }
  });

  it("fails closed without invoking provider on invalid projectId, malformed or hostile terms, and preserves null-prototype carriers", async () => {
    let calls = 0;
    const provider = withFundsProvider(() => {
      calls += 1;
      return Effect.succeed({ funds: validFundsView(), guards: [sql`1`] });
    });

    const badProjectIds = ["", "   ", " proj-1", "proj-1\n", "proj-1\u200b"];
    for (const badId of badProjectIds) {
      const read = await Effect.runPromise(programFundsOf(badId, validProgramTerms).pipe(Effect.provide(provider)));
      expect(read).toEqual({ funds: undefined, guards: [] });
    }

    const revoked = Proxy.revocable(baseTermsInput, {});
    revoked.revoke();

    const throwingTerms = {};
    Object.defineProperty(throwingTerms, "amount", {
      enumerable: true,
      get() {
        throw new Error("boom");
      },
    });

    const inheritedTerms: unknown = Object.create(baseTermsInput);

    const badTermsInputs: ReadonlyArray<unknown> = [
      null,
      undefined,
      "bad",
      [],
      revoked.proxy,
      throwingTerms,
      inheritedTerms,
    ];

    for (const badTerms of badTermsInputs) {
      const res = await Effect.runPromise(programFunds("proj-1", badTerms).pipe(Effect.provide(provider)));
      expect(res.snapshot.finalized).toBe(false);
      expect(res.observedAt).toBeUndefined();
    }

    const badProgramTerms: ReadonlyArray<unknown> = [
      null,
      "bad",
      Object.create(validProgramTerms),
      { amount: validProgramTerms.amount, deployments: "not-array" },
      { amount: validProgramTerms.amount, deployments: new Array(1) },
      { amount: { currency: "USDC", decimals: 6, network: "base" }, deployments: [Object.create(validProgramTerms.deployments[0]) as unknown] },
    ];
    for (const bad of badProgramTerms) {
      const res = await Effect.runPromise(programFundsOf("proj-1", bad as ProgramTerms).pipe(Effect.provide(provider)));
      expect(res).toEqual({ funds: undefined, guards: [] });
    }

    expect(calls).toBe(0);

    const nullProtoAmount = Object.assign(Object.create(null) as Record<string, unknown>, baseTermsInput.amount);
    const nullProtoDep = Object.assign(Object.create(null) as Record<string, unknown>, baseTermsInput.settlement.deployments[0]);
    const nullProtoSettlement = Object.assign(Object.create(null) as Record<string, unknown>, { deployments: [nullProtoDep] });
    const nullProtoTerms = Object.assign(Object.create(null) as Record<string, unknown>, {
      version: "1",
      status: "open",
      amount: nullProtoAmount,
      settlement: nullProtoSettlement,
    });
    const noMillisIso = "2026-12-14T08:00:00Z";
    const ok = await Effect.runPromise(
      programFunds("proj-1", nullProtoTerms).pipe(
        Effect.provide(withFundsProvider(() => Effect.succeed({ funds: validFundsView({ snapshotAt: noMillisIso }), guards: [sql`1`] }))),
      ),
    );
    expect(ok.snapshot.finalized).toBe(true);
    expect(ok.snapshot.asset).toBe("USDC");
    expect(ok.snapshot.observedAt).toBe(Date.parse(noMillisIso));
    expect(ok.observedAt).toBe(noMillisIso);
  });
});
