// spec/frontend/projections.md, "Payment states keep award, funding and settlement apart"
import { vectors } from "../../kernels/vectors.ts";
import { paymentFacts } from "./status.ts";

interface PaidPayment {
  readonly deliveryState: "paid";
  readonly state: "paid";
  readonly transactionId: string | null;
}

const paid = (transactionId: string | null): PaidPayment => ({ deliveryState: "paid", state: "paid", transactionId });

export const aBlankTransactionIdIsNotExactFinality = vectors<PaidPayment, readonly [boolean, boolean]>([
  [paid("0xabc"), [true, false]],
  [paid(" 0xabc "), [true, false]],
  [paid(""), [false, true]],
  [paid("   "), [false, true]],
  [paid("\t\n"), [false, true]],
  [paid("\u200b"), [false, true]],
  [paid("\u2060"), [false, true]],
  [paid(" \u200b "), [false, true]],
  [paid(null), [false, true]],
], (payment) => {
  const facts = paymentFacts(payment);
  return [facts.exactFinality, facts.submitted] as const;
});
