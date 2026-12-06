// spec/contributor/agentKey.md, "An account holds at most one agent key in use, and creating one revokes the previous"
lemma RetiredWereIssued(s: AgentKeys)
  requires alwaysKeyInUseWasIssued(s) && alwaysRevokedWereIssued(s)
  ensures forall r :: r in retired(s) ==> r > 0 && r <= s.issued
{
  if s.inUse > 0 {
    forall r | r in retired(s)
      ensures r > 0 && r <= s.issued
    {
      if r !in s.revoked {
        ProofLib.FilterMember((set_x: int) => !((set_x in s.revoked)), [s.inUse], r);
        assert r in [s.inUse];
      }
    }
  }
}

lemma createKey_ensures(s: AgentKeys)
  ensures (inv(s) ==> canCreateKey(s) ==> alwaysRevokedKeyNeverInUse(createKey(s)))
  ensures (inv(s) ==> canCreateKey(s) ==> alwaysKeyInUseWasIssued(createKey(s)))
  ensures (inv(s) ==> canCreateKey(s) ==> alwaysRevokedWereIssued(createKey(s)))
  ensures (inv(s) ==> canCreateKey(s) ==> alwaysKeyActsOnlyAsItsOwner(createKey(s)))
  ensures (inv(s) ==> canCreateKey(s) ==> stepRevokedStaysRevoked(s, createKey(s)))
  ensures (inv(s) ==> canCreateKey(s) ==> stepAcceptedOnlyInUse(s, "createKey", createKey(s)))
{
  if inv(s) && canCreateKey(s) {
    var after := createKey(s);
    RetiredWereIssued(s);
    assert after.revoked == retired(s);
    assert after.inUse !in after.revoked;
  }
}

lemma revokeKey_ensures(s: AgentKeys)
  ensures (inv(s) ==> canRevokeKey(s) ==> alwaysRevokedKeyNeverInUse(revokeKey(s)))
  ensures (inv(s) ==> canRevokeKey(s) ==> alwaysKeyInUseWasIssued(revokeKey(s)))
  ensures (inv(s) ==> canRevokeKey(s) ==> alwaysRevokedWereIssued(revokeKey(s)))
  ensures (inv(s) ==> canRevokeKey(s) ==> alwaysKeyActsOnlyAsItsOwner(revokeKey(s)))
  ensures (inv(s) ==> canRevokeKey(s) ==> stepRevokedStaysRevoked(s, revokeKey(s)))
  ensures (inv(s) ==> canRevokeKey(s) ==> stepAcceptedOnlyInUse(s, "revokeKey", revokeKey(s)))
{
  if inv(s) && canRevokeKey(s) {
    var after := revokeKey(s);
    RetiredWereIssued(s);
    assert after.revoked == retired(s);
  }
}
