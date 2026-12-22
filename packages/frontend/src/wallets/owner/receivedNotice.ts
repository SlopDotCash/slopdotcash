// spec/frontend/ownerVault.md, "Only a finalized matching result registers or counts, and a refusal or failed read keeps the saved request"

/** @throws {never} */
export function receivedNotice(operation: "deposit" | "withdraw", network: string, hash: string): string {
  const recordedNetwork = network.trim();
  return `${operation.trim().toLowerCase() === "deposit" ? "Deposit received" : "Withdrawal sent"} in a ${recordedNetwork} block. It counts once ${recordedNetwork} finalizes that block, usually within 20 minutes; you can leave this page. ${hash.trim()}`;
}
