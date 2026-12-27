// spec/slopbot/cardPages.md, "Settings shows the saved card, its charges and one refund, and warns before a removal that would lock the person out"
const usable = (minor: number): boolean => Number.isSafeInteger(minor) && minor >= 0;

const grouped = (whole: bigint): string => whole.toLocaleString("en-US");

/** @throws {never} */
export function dollars(minor: number): string {
  if (!usable(minor)) return "—";
  const cents = BigInt(minor);
  return `$${grouped(cents / 100n)}.${String(cents % 100n).padStart(2, "0")}`;
}

/** @throws {never} */
export function price(minor: number): string {
  if (!usable(minor)) return "—";
  return minor % 100 === 0 ? `$${grouped(BigInt(minor) / 100n)}` : dollars(minor);
}
