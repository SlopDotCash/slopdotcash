// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"; spec/backend/sponsorProgrammes.md, "The project owner can never withdraw or redirect a sponsor's balance"; spec/backend/sponsorProgrammes.md, "Only an out-of-rotation project unlocks a sponsor reallocation or refund intent"
export type SponsorNetworkName = "base" | "solana" | "robinhood" | "ethereum";
export type SponsorAssetSymbol = "USDC" | "USDG";

const version = "sponsor-programme-v1" as const;
const title = "Sponsor programme terms" as const;
const effectiveDate = "2026-12-06" as const;

const clauses = [
  "A sponsor programme funds a monthly Points pool on an active registered project that the sponsor does not own.",
  "Each programme binds its sponsor account, target project, start month, duration (1 to 36 UTC months), monthly budget, network and asset, immutable HTTPS rules URL and SHA-256 digest, and accepted terms digest.",
  "Sponsor funds are tracked in the sponsor programme balance. The project owner can never withdraw, redirect, or cancel sponsor funds.",
  "Funded months distribute awards by accepted-work Points (and any published maintainer share) under the project monthly close, with a 10% (1000 bps) Slop sponsor programme fee.",
  "While the project remains in rotation under the backlog rule, unspent funds stay committed to it. If the project falls out of rotation, the sponsor may open one pending intent at a time to reallocate unspent funds to another active in-rotation project it does not own or request a refund, and may cancel or execute that intent.",
  "Terms acceptance, deposits, monthly payouts, out-of-rotation notices, and reallocation or refund intents and executions are recorded as append-only public receipts on the programme page.",
] as const;

const canonicalText = [title, `Version: ${version}`, `Effective: ${effectiveDate}`, "", ...clauses.map((clause, index) => `${index + 1}. ${clause}`)].join("\n");

export const SPONSOR_PROGRAMME_TERMS = {
  version,
  title,
  effectiveDate,
  clauses,
  canonicalText,
  sha256: "50946393d3d0380ca23403a26fdc7f3dc350390de33b99205a040e1230731b50",
} as const;

/** @throws {never} */
export function sponsorAssetForNetwork(network: SponsorNetworkName): SponsorAssetSymbol {
  const recorded = typeof network === "string" ? network.trim().toLowerCase().replaceAll("-", "").replaceAll("_", "").replaceAll(" ", "") : network;
  return recorded === "robinhood" ? "USDG" : "USDC";
}
