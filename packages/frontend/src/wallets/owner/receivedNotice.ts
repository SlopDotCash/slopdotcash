// spec/frontend/ownerVault.md, "Only a finalized matching result registers or counts, and a refusal or failed read keeps the saved request"

/** @throws {never} */
export function receivedNotice(operation: "deposit" | "withdraw", network: string, hash: string): string {
  const chain = network.trim();
  const reference = hash.trim();
  const where = chain === "" ? "in a block" : `in a ${chain} block`;
  const finalizes = chain === "" ? "that block finalizes" : `${chain} finalizes that block`;
  return `${operation === "deposit" ? "Deposit received" : "Withdrawal sent"} ${where}. It counts once ${finalizes}, usually within 20 minutes; you can leave this page.${reference === "" ? "" : ` ${reference}`}`;
}
