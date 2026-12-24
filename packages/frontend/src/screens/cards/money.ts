// spec/slopbot/cardPages.md, "Settings shows the saved card, its charges and one refund, and warns before a removal that would lock the person out"
/** @throws {never} */
export function dollars(minor: number): string {
  return `$${(minor / 100).toFixed(2)}`;
}

/** @throws {never} */
export function price(minor: number): string {
  return minor % 100 === 0 ? `$${String(minor / 100)}` : dollars(minor);
}
