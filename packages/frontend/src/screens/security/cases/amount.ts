// spec/security/cases.md, "An award commits only under paid terms, eligibility and project clearance"

const typedAmount = /^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?$/u;

/** A typed decimal award as positive integer minor units, without floats; undefined for anything else. @throws {never} */
export function decimalToMinor(text: string, decimals: number): string | undefined {
  const match = typedAmount.exec(text.trim());
  if (match === null) return undefined;
  const whole = (match[1] ?? "").replaceAll(",", "");
  if (whole.length > 16) return undefined;
  const fraction = match[2] ?? "";
  if (fraction.length > decimals) return undefined;
  const minor = BigInt(whole) * 10n ** BigInt(decimals) + BigInt(fraction.padEnd(decimals, "0") || "0");
  return minor === 0n ? undefined : minor.toString();
}
