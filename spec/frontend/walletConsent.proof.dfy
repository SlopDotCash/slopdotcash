// spec/frontend/walletConsent.md, "A claim connects one wallet of the award's family and never replaces a confirmed address"
lemma ClaimAcceptanceUsesFilter(awardChain: backend__wallets_WalletChain, wallets: seq<ClaimableWallet>, walletAddress: string)
  ensures claimAccepts(awardChain, wallets, walletAddress) ==
    backend__wallets_claimRegistrationAllows(walletAddress,
      (var s_map := ProofLib.Filter((w: ClaimableWallet) => (w.confirmed && sameFamily(w.chain, awardChain)), wallets);
       seq(|s_map|, i_map requires 0 <= i_map < |s_map| => var w := s_map[i_map]; w.address)))
{
}

lemma lawClaimKeepsConfirmedAddress_ensures(awardChain: backend__wallets_WalletChain, wallets: seq<ClaimableWallet>, walletAddress: string, held: ClaimableWallet)
  ensures (lawClaimKeepsConfirmedAddress(awardChain, wallets, walletAddress, held) == true)
{
  if claimAccepts(awardChain, wallets, walletAddress) && held in wallets &&
      held.confirmed && sameFamily(held.chain, awardChain) {
    var eligible := (w: ClaimableWallet) => (w.confirmed && sameFamily(w.chain, awardChain));
    var s_map := ProofLib.Filter(eligible, wallets);
    ProofLib.FilterMember(eligible, wallets, held);
    var i :| 0 <= i < |s_map| && s_map[i] == held;
    var addresses := seq(|s_map|, i_map requires 0 <= i_map < |s_map| => var w := s_map[i_map]; w.address);
    assert addresses[i] == held.address;
    assert held.address in addresses;
    ClaimAcceptanceUsesFilter(awardChain, wallets, walletAddress);
    assert backend__wallets_claimRegistrationAllows(walletAddress, addresses);
    assert held.address == walletAddress;
  }
}

lemma lawFirstWalletClaims_ensures(awardChain: backend__wallets_WalletChain, wallets: seq<ClaimableWallet>, walletAddress: string)
  ensures (lawFirstWalletClaims(awardChain, wallets, walletAddress) == true)
{
  if walletAddress != "" && !(exists w :: w in wallets && w.confirmed) {
    var eligible := (w: ClaimableWallet) => (w.confirmed && sameFamily(w.chain, awardChain));
    forall i | 0 <= i < |wallets|
      ensures !eligible(wallets[i])
    {
      assert wallets[i] in wallets;
    }
    ProofLib.FilterNone(eligible, wallets);
    ClaimAcceptanceUsesFilter(awardChain, wallets, walletAddress);
  }
}
