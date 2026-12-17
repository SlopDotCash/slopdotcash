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
  [paid("\u0000"), [false, true]],
  [paid("\u0007\u001b"), [false, true]],
  [paid("\ue000"), [false, true]],
  [paid("\ud800"), [false, true]],
  [paid("\u0301"), [false, true]],
  [paid("\u2800"), [false, true]],
  [paid("0x abc"), [false, true]],
  [paid("0x\u200babc"), [false, true]],
  [paid(null), [false, true]],
], (payment) => {
  const facts = paymentFacts(payment);
  return [facts.exactFinality, facts.submitted] as const;
});
