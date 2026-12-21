// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { vectors } from "../../kernels/vectors.ts";
import { type StandingDepositRow, type StandingPhase, standingDepositPhase } from "./standingDeposit.vibe";

const row = (withdrawRequestedAt: string | null): StandingDepositRow => ({
  round: 1,
  item: "item",
  amount: "1",
  askedAt: null,
  due: [],
  paid: { network: "robinhood-mainnet", depositId: 1, token: "token", amount: "1", transaction: "tx", at: "2026-01-01T00:00:00.000Z", finalized: true },
  outcome: null,
  outcomeAt: null,
  resolveTransaction: null,
  withdrawRequestedAt,
  outcomeReason: null,
});

const at = (iso: string) => Date.parse(iso);

// Coverage ends 340 days after payment (2026-12-07); the deposit is due back
// 21 days after coverage ends or an earlier withdrawal, whichever came first.
export const aWithdrawalAfterCoverageEndsDoesNotDelayTheDueBackDate = vectors<readonly [string | null, string], StandingPhase | null>(
  [
    [["2026-12-17T00:00:00.000Z", "2026-12-17T00:00:00.000Z"], { phase: "waiting", asked: false, coverEndedAt: new Date("2026-12-07T00:00:00.000Z"), dueBackAt: new Date("2026-12-28T00:00:00.000Z") }],
    [["2026-01-11T00:00:00.000Z", "2026-01-11T00:00:00.000Z"], { phase: "waiting", asked: true, coverEndedAt: new Date("2026-01-11T00:00:00.000Z"), dueBackAt: new Date("2026-02-01T00:00:00.000Z") }],
    [[null, "2026-01-11T00:00:00.000Z"], { phase: "covering", coverEndsAt: new Date("2026-12-07T00:00:00.000Z") }],
  ],
  ([withdrawRequestedAt, now]) => standingDepositPhase(row(withdrawRequestedAt), at(now)),
);
