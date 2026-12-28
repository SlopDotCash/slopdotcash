// spec/frontend/composition.md, "Account changes erase drafts and preserve every child invariant"
export function automaticPaymentKey(account: number): string {
  return `automatic-payment:${account}`;
}
