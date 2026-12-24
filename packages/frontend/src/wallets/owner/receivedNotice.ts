// spec/frontend/ownerVault.md, "Only a finalized matching result registers or counts, and a refusal or failed read keeps the saved request"

/** @throws {never} */
export function receivedNotice(operation: "deposit" | "withdraw", network: string, hash: string): string {
  const deposit = typeof operation === "string" && operation.trim().toLowerCase() === "deposit";
  const place = typeof network === "string" ? network.trim() : network;
  const id = typeof hash === "string" ? hash.trim() : hash;
  return `${deposit ? "Deposit received" : "Withdrawal sent"} in a ${place} block. It counts once ${place} finalizes that block, usually within 20 minutes; you can leave this page. ${id}`;
}
