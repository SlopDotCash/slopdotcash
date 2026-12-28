// spec/frontend/feePages.md, "The wallet is asked only after a fresh read shows the same amount due, from one saved attempt per item"
import { isTransactionHash } from "../../wallets/owner/evmEvidence.ts";

export function enteredTransactionHash(candidate: string): string | undefined {
  const trimmed = candidate.trim();
  return isTransactionHash(trimmed) ? trimmed : undefined;
}
