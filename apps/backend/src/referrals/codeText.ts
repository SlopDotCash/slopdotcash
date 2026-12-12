// spec/backend/referralCodes.md, "A current reservation resolves through current open membership"

/** @throws {never} */
export function referralCodeText(segment: string): string {
  const named = segment.replace(/\/$/u, "");
  try {
    return decodeURIComponent(named);
  } catch {
    return "";
  }
}
