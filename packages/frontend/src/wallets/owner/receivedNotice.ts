// spec/frontend/ownerVault.md, "Only a finalized matching result registers or counts, and a refusal or failed read keeps the saved request"

/** @throws {never} */
export function receivedNotice(operation: "deposit" | "withdraw", network: string, hash: string): string {
  const place = network.trim();
  const id = hash.trim();
  const where = place === "" ? "in a block" : `in a ${place} block`;
  const finalizes = place === "" ? "that block finalizes" : `${place} finalizes that block`;
  return `${operation === "deposit" ? "Deposit received" : "Withdrawal sent"} ${where}. It counts once ${finalizes}, usually within 20 minutes; you can leave this page.${id === "" ? "" : ` ${id}`}`;
}
