// Appending a member, an award or a claim with a fresh key keeps one occurrence per key.
lemma join_ensures(s: Participation, actor: int)
  ensures (inv(s) ==> canJoin(s, actor) ==> alwaysMembersWellFormed(join(s, actor)))
  ensures (inv(s) ==> canJoin(s, actor) ==> alwaysClosedAreMembers(join(s, actor)))
  ensures (inv(s) ==> canJoin(s, actor) ==> alwaysClaimsUnique(join(s, actor)))
  ensures (inv(s) ==> canJoin(s, actor) ==> alwaysLinksClaimed(join(s, actor)))
  ensures (inv(s) ==> canJoin(s, actor) ==> alwaysAwardsWellFormed(join(s, actor)))
  ensures (inv(s) ==> canJoin(s, actor) ==> stepAwardsPermanent(s, join(s, actor)))
  ensures (inv(s) ==> canJoin(s, actor) ==> stepNoAwardFromCutoff(s, "join", join(s, actor)))
{
  if inv(s) && canJoin(s, actor) {
    MembersMeaning(s);
    AppendUniqueMember(s.members, Member(actor, s.now, 5));
    MembersMeaning(join(s, actor));
  }
}

lemma connectX_ensures(s: Participation, actor: int, xId: int)
  ensures (inv(s) ==> canConnectX(s, actor, xId) ==> alwaysMembersWellFormed(connectX(s, actor, xId)))
  ensures (inv(s) ==> canConnectX(s, actor, xId) ==> alwaysClosedAreMembers(connectX(s, actor, xId)))
  ensures (inv(s) ==> canConnectX(s, actor, xId) ==> alwaysClaimsUnique(connectX(s, actor, xId)))
  ensures (inv(s) ==> canConnectX(s, actor, xId) ==> alwaysLinksClaimed(connectX(s, actor, xId)))
  ensures (inv(s) ==> canConnectX(s, actor, xId) ==> alwaysAwardsWellFormed(connectX(s, actor, xId)))
  ensures (inv(s) ==> canConnectX(s, actor, xId) ==> stepAwardsPermanent(s, connectX(s, actor, xId)))
  ensures (inv(s) ==> canConnectX(s, actor, xId) ==> stepNoAwardFromCutoff(s, "connectX", connectX(s, actor, xId)))
{
  if inv(s) && canConnectX(s, actor, xId) {
    var after := connectX(s, actor, xId);
    ClaimsGrow(s, actor, xId);
    if !claimed(s, xId) {
      AppendUniqueClaim(s.claims, XClaim(xId, actor));
    }
    if earnsAward(s, actor, xId) {
      AppendUniqueAward(s.awards, XAward(actor, xId, s.now, 10));
    }
    forall k | k in after.links
      ensures claimedBy(after, k.xId, k.actor)
    {
      var kept := ProofLib.Filter((o: XLink) => (o.actor != actor), s.links);
      if k in kept {
        ProofLib.FilterMember((o: XLink) => (o.actor != actor), s.links, k);
      }
    }
  }
}

lemma retainStoredAward_ensures(s: Participation, a: XAward)
  ensures (inv(s) ==> canRetainStoredAward(s, a) ==> alwaysMembersWellFormed(retainStoredAward(s, a)))
  ensures (inv(s) ==> canRetainStoredAward(s, a) ==> alwaysClosedAreMembers(retainStoredAward(s, a)))
  ensures (inv(s) ==> canRetainStoredAward(s, a) ==> alwaysClaimsUnique(retainStoredAward(s, a)))
  ensures (inv(s) ==> canRetainStoredAward(s, a) ==> alwaysLinksClaimed(retainStoredAward(s, a)))
  ensures (inv(s) ==> canRetainStoredAward(s, a) ==> alwaysAwardsWellFormed(retainStoredAward(s, a)))
  ensures (inv(s) ==> canRetainStoredAward(s, a) ==> stepAwardsPermanent(s, retainStoredAward(s, a)))
  ensures (inv(s) ==> canRetainStoredAward(s, a) ==> stepNoAwardFromCutoff(s, "retainStoredAward", retainStoredAward(s, a)))
{
  if inv(s) && canRetainStoredAward(s, a) {
    ClaimsGrow(s, a.actor, a.xId);
    if !claimed(s, a.xId) {
      AppendUniqueClaim(s.claims, XClaim(a.xId, a.actor));
    }
    AppendUniqueAward(s.awards, a);
  }
}

lemma ClaimsGrow(s: Participation, actor: int, xId: int)
  requires !claimedByOther(s, xId, actor)
  ensures forall c :: c in s.claims ==> c in withClaim(s, actor, xId)
  ensures exists c :: c in withClaim(s, actor, xId) && c.xId == xId && c.actor == actor
{
  if !claimed(s, xId) {
    assert withClaim(s, actor, xId)[|s.claims|] == XClaim(xId, actor);
  } else {
    var c :| c in s.claims && c.xId == xId;
  }
}

lemma AppendUniqueClaim(xs: seq<XClaim>, n: XClaim)
  requires forall c :: c in xs ==> |ProofLib.Filter((o: XClaim) => (o.xId == c.xId), xs)| == 1
  requires forall c :: c in xs ==> c.xId != n.xId
  ensures forall c :: c in xs + [n] ==> |ProofLib.Filter((o: XClaim) => (o.xId == c.xId), xs + [n])| == 1
{
  forall c | c in xs + [n]
    ensures |ProofLib.Filter((o: XClaim) => (o.xId == c.xId), xs + [n])| == 1
  {
    ProofLib.FilterAppend((o: XClaim) => (o.xId == c.xId), xs, n);
    if c.xId == n.xId {
      ProofLib.FilterNone((o: XClaim) => (o.xId == c.xId), xs);
    }
  }
}

lemma MembersMeaning(s: Participation)
  ensures alwaysMembersWellFormed(s) == !((exists m :: m in s.members && !(((((m.actor > 0) && (m.welcome == 5)) && (m.joinedAt <= s.now)) && (|ProofLib.Filter((o: Member) => (o.actor == m.actor), s.members)| == 1)))))
{
}

lemma initialHolds_ensures()
  ensures inv(initialHolds())
{
  var s := initialHolds();
  assert alwaysMembersWellFormed(s) by {
    MembersMeaning(s);
    reveal ProofLib.Filter();
    forall m | m in s.members
      ensures m.actor > 0 && m.welcome == 5 && m.joinedAt <= s.now &&
        |ProofLib.Filter((o: Member) => o.actor == m.actor, s.members)| == 1
    {
      var i := if m == s.members[0] then 0 else 1;
      assert m == s.members[i];
      ProofLib.FilterOne((o: Member) => o.actor == m.actor, s.members, i);
    }
  }
  assert alwaysClosedAreMembers(s);
  assert claimedBy(s, 7, 1);
  assert alwaysClaimsUnique(s) by {
    reveal ProofLib.Filter();
    forall c | c in s.claims
      ensures c.xId > 0 && c.actor > 0 &&
        |ProofLib.Filter((o: XClaim) => o.xId == c.xId, s.claims)| == 1
    {
      assert c == s.claims[0];
      ProofLib.FilterOne((o: XClaim) => o.xId == c.xId, s.claims, 0);
    }
  }
  assert alwaysLinksClaimed(s);
  assert alwaysAwardsWellFormed(s) by {
    reveal ProofLib.Filter();
    forall a | a in s.awards
      ensures a.awardedAt < participationEnd + 24 && a.points == 10 && a.actor > 0 && a.xId > 0 &&
        claimedBy(s, a.xId, a.actor) &&
        |ProofLib.Filter((o: XAward) => o.actor == a.actor, s.awards)| == 1 &&
        |ProofLib.Filter((o: XAward) => o.xId == a.xId, s.awards)| == 1
    {
      assert a == s.awards[0];
      ProofLib.FilterOne((o: XAward) => o.actor == a.actor, s.awards, 0);
      ProofLib.FilterOne((o: XAward) => o.xId == a.xId, s.awards, 0);
    }
  }
}

lemma AppendUniqueMember(xs: seq<Member>, n: Member)
  requires forall m :: m in xs ==> |ProofLib.Filter((o: Member) => (o.actor == m.actor), xs)| == 1
  requires forall m :: m in xs ==> m.actor != n.actor
  ensures forall m :: m in xs + [n] ==> |ProofLib.Filter((o: Member) => (o.actor == m.actor), xs + [n])| == 1
{
  forall m | m in xs + [n]
    ensures |ProofLib.Filter((o: Member) => (o.actor == m.actor), xs + [n])| == 1
  {
    ProofLib.FilterAppend((o: Member) => (o.actor == m.actor), xs, n);
    if m.actor == n.actor {
      ProofLib.FilterNone((o: Member) => (o.actor == m.actor), xs);
    }
  }
}

lemma AppendUniqueAward(xs: seq<XAward>, n: XAward)
  requires forall a :: a in xs ==> |ProofLib.Filter((o: XAward) => (o.actor == a.actor), xs)| == 1
  requires forall a :: a in xs ==> |ProofLib.Filter((o: XAward) => (o.xId == a.xId), xs)| == 1
  requires forall a :: a in xs ==> a.actor != n.actor && a.xId != n.xId
  ensures forall a :: a in xs + [n] ==> |ProofLib.Filter((o: XAward) => (o.actor == a.actor), xs + [n])| == 1
  ensures forall a :: a in xs + [n] ==> |ProofLib.Filter((o: XAward) => (o.xId == a.xId), xs + [n])| == 1
{
  forall a | a in xs + [n]
    ensures |ProofLib.Filter((o: XAward) => (o.actor == a.actor), xs + [n])| == 1
    ensures |ProofLib.Filter((o: XAward) => (o.xId == a.xId), xs + [n])| == 1
  {
    ProofLib.FilterAppend((o: XAward) => (o.actor == a.actor), xs, n);
    ProofLib.FilterAppend((o: XAward) => (o.xId == a.xId), xs, n);
    if a.actor == n.actor {
      ProofLib.FilterNone((o: XAward) => (o.actor == a.actor), xs);
    }
    if a.xId == n.xId {
      ProofLib.FilterNone((o: XAward) => (o.xId == a.xId), xs);
    }
  }
}

lemma close_ensures(s: Participation, actor: int)
  ensures (inv(s) ==> canClose(s, actor) ==> alwaysMembersWellFormed(close(s, actor)))
  ensures (inv(s) ==> canClose(s, actor) ==> alwaysClosedAreMembers(close(s, actor)))
  ensures (inv(s) ==> canClose(s, actor) ==> alwaysClaimsUnique(close(s, actor)))
  ensures (inv(s) ==> canClose(s, actor) ==> alwaysLinksClaimed(close(s, actor)))
  ensures (inv(s) ==> canClose(s, actor) ==> alwaysAwardsWellFormed(close(s, actor)))
  ensures (inv(s) ==> canClose(s, actor) ==> stepAwardsPermanent(s, close(s, actor)))
  ensures (inv(s) ==> canClose(s, actor) ==> stepNoAwardFromCutoff(s, "close", close(s, actor)))
{
  if inv(s) && canClose(s, actor) {
    var after := close(s, actor);
    forall a | a in after.closed
      ensures isMember(after, a)
    {
      var added := ProofLib.Filter((set_x: int) => !((set_x in s.closed)), [actor]);
      if a !in s.closed {
        assert a in added;
        ProofLib.FilterMember((set_x: int) => !((set_x in s.closed)), [actor], a);
      }
    }
    LinksKept(s, actor);
  }
}

lemma disconnectX_ensures(s: Participation, actor: int)
  ensures (inv(s) ==> canDisconnectX(s, actor) ==> alwaysMembersWellFormed(disconnectX(s, actor)))
  ensures (inv(s) ==> canDisconnectX(s, actor) ==> alwaysClosedAreMembers(disconnectX(s, actor)))
  ensures (inv(s) ==> canDisconnectX(s, actor) ==> alwaysClaimsUnique(disconnectX(s, actor)))
  ensures (inv(s) ==> canDisconnectX(s, actor) ==> alwaysLinksClaimed(disconnectX(s, actor)))
  ensures (inv(s) ==> canDisconnectX(s, actor) ==> alwaysAwardsWellFormed(disconnectX(s, actor)))
  ensures (inv(s) ==> canDisconnectX(s, actor) ==> stepAwardsPermanent(s, disconnectX(s, actor)))
  ensures (inv(s) ==> canDisconnectX(s, actor) ==> stepNoAwardFromCutoff(s, "disconnectX", disconnectX(s, actor)))
{
  if inv(s) && canDisconnectX(s, actor) {
    LinksKept(s, actor);
  }
}

lemma reopen_ensures(s: Participation, actor: int)
  ensures (inv(s) ==> canReopen(s, actor) ==> alwaysMembersWellFormed(reopen(s, actor)))
  ensures (inv(s) ==> canReopen(s, actor) ==> alwaysClosedAreMembers(reopen(s, actor)))
  ensures (inv(s) ==> canReopen(s, actor) ==> alwaysClaimsUnique(reopen(s, actor)))
  ensures (inv(s) ==> canReopen(s, actor) ==> alwaysLinksClaimed(reopen(s, actor)))
  ensures (inv(s) ==> canReopen(s, actor) ==> alwaysAwardsWellFormed(reopen(s, actor)))
  ensures (inv(s) ==> canReopen(s, actor) ==> stepAwardsPermanent(s, reopen(s, actor)))
  ensures (inv(s) ==> canReopen(s, actor) ==> stepNoAwardFromCutoff(s, "reopen", reopen(s, actor)))
{
  if inv(s) && canReopen(s, actor) {
    var after := reopen(s, actor);
    forall a | a in after.closed
      ensures isMember(after, a)
    {
      ProofLib.FilterMember((set_x: int) => !((set_x in [actor])), s.closed, a);
    }
  }
}

lemma LinksKept(s: Participation, actor: int)
  requires alwaysLinksClaimed(s)
  ensures forall k :: k in ProofLib.Filter((k: XLink) => (k.actor != actor), s.links) ==> claimedBy(s, k.xId, k.actor)
{
  forall k | k in ProofLib.Filter((k: XLink) => (k.actor != actor), s.links)
    ensures claimedBy(s, k.xId, k.actor)
  {
    ProofLib.FilterMember((k: XLink) => (k.actor != actor), s.links, k);
  }
}
