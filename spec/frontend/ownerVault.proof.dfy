lemma lawOtherNetworksKeepTheirWallet_ensures(savedWallets: seq<frontend__walletConsent_ClaimableWallet>, setupChain: backend__wallets_WalletChain, setupWallet: string, heldWallet: frontend__walletConsent_ClaimableWallet)
  ensures (lawOtherNetworksKeepTheirWallet(savedWallets, setupChain, setupWallet, heldWallet) == true)
{
  ProofLib.FilterMember((w: frontend__walletConsent_ClaimableWallet) => (w.chain != setupChain), savedWallets, heldWallet);
}

lemma lawMoreInTheLatestBlockThanTheReviewStopsTheSend_ensures(openedFree: seq<int>, heldRead: bool, finalFunds: SeenFunds, latestFunds: SeenFunds)
  ensures (lawMoreInTheLatestBlockThanTheReviewStopsTheSend(openedFree, heldRead, finalFunds, latestFunds) == true)
{
  settlement__money_lawNumericOrderTransitive_ensures(latestFunds.free, finalFunds.free, openedFree);
}
