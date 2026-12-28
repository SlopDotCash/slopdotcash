// spec/frontend/wallets.md, "A Solana wallet qualifies only with a solana chain, connect and sign-message features"
import type { WalletOffer } from "../../wallets/core/discovery.vibe";

export function solanaFeeOffers(offers: ReadonlyArray<WalletOffer>): ReadonlyArray<WalletOffer> {
  return offers.filter((offer) => offer.family === "solana" && offer.solanaFunding);
}
