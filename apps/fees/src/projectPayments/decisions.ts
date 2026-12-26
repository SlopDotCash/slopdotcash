// spec/fees/projectPayments.md, "A payment is paid only when it is final on chain and matches its record"
export interface PaymentDecisionLine {
  readonly payment: number;
  readonly txId: string;
  readonly outcome: "paid" | "failed";
  readonly usedBy?: string;
  readonly reason: string;
}

export const paymentDecisions: ReadonlyArray<PaymentDecisionLine> = [];

const leastReason = 20;

/** @throws {never} */
export function decisionFor(lines: ReadonlyArray<PaymentDecisionLine>, payment: number, txId: string): PaymentDecisionLine | undefined {
  return lines.find((line) => line.payment === payment && line.txId.toLowerCase() === txId.toLowerCase() && line.reason.trim().length >= leastReason);
}
