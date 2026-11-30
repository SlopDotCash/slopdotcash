lemma WalletSignInFilterIn<T>(p: T -> bool, xs: seq<T>)
  ensures forall x :: x in ProofLib.Filter(p, xs) ==> x in xs && p(x)
{
  forall x | x in ProofLib.Filter(p, xs)
    ensures x in xs && p(x)
  {
    ProofLib.FilterMember(p, xs, x);
  }
}

lemma WalletSignInStepOnlyIsFilter(before: WalletSignIn, via: string, after: WalletSignIn)
  ensures stepOnlyOwnersTurnOn(before, via, after) == (!((|ProofLib.Filter((set_x: string) => !((set_x in after.disabled)), before.disabled)| > 0)) || (via == "setWalletSignIn"))
{
}

lemma WalletSignInDisabledKept(before: WalletSignIn, via: string, after: WalletSignIn)
  requires forall d :: d in before.disabled ==> d in after.disabled
  ensures stepOnlyOwnersTurnOn(before, via, after)
{
  WalletSignInStepOnlyIsFilter(before, via, after);
  ProofLib.FilterNone((set_x: string) => !((set_x in after.disabled)), before.disabled);
}

lemma WalletSignInNarrowed(s: WalletSignIn, t: WalletSignIn)
  requires inv(s)
  requires t.lastChallenge == s.lastChallenge && t.lastSession == s.lastSession && t.now >= s.now && t.used == s.used
  requires forall c :: c in t.challenges ==> c in s.challenges
  requires forall x :: x in t.sessions ==> x in s.sessions && !(x.actor in t.disabled)
  ensures alwaysChallengesIssued(t) && alwaysSessionsBounded(t) && alwaysNoSessionWhileOff(t)
{
}

lemma WalletSignInWithoutIsFilter(actor: string, s: WalletSignIn)
  ensures without(actor, s) == ProofLib.Filter((x: WalletSession) => (x.actor != actor), s.sessions)
{
}

lemma WalletSignInWithout(actor: string, s: WalletSignIn)
  ensures forall x :: x in without(actor, s) ==> x in s.sessions && x.actor != actor
{
  WalletSignInWithoutIsFilter(actor, s);
  WalletSignInFilterIn((x: WalletSession) => (x.actor != actor), s.sessions);
}

lemma WalletSignInTurnOff(s: WalletSignIn, actor: string, after: WalletSignIn)
  requires inv(s)
  requires after == s.(disabled := (s.disabled + ProofLib.Filter((set_x: string) => !((set_x in s.disabled)), [actor])), sessions := without(actor, s))
  ensures alwaysChallengesIssued(after) && alwaysSessionsBounded(after) && alwaysNoSessionWhileOff(after)
  ensures forall d :: d in s.disabled ==> d in after.disabled
{
  WalletSignInWithout(actor, s);
  WalletSignInFilterIn((set_x: string) => !((set_x in s.disabled)), [actor]);
  WalletSignInNarrowed(s, after);
}

lemma WalletSignInDisableForIsFilter(s: WalletSignIn, actor: string, admin: bool, by_: string)
  ensures disableFor(s, actor, admin, by_) == s.(disabled := (s.disabled + ProofLib.Filter((set_x: string) => !((set_x in s.disabled)), [actor])), sessions := without(actor, s))
{
}

lemma WalletSignInTurnOffIsFilter(s: WalletSignIn, github: bool, by_: string)
  ensures setWalletSignIn(s, false, github, by_) == s.(disabled := (s.disabled + ProofLib.Filter((set_x: string) => !((set_x in s.disabled)), [by_])), sessions := without(by_, s))
{
}

lemma WalletSignInTurnOnIsFilter(s: WalletSignIn, github: bool, by_: string)
  ensures setWalletSignIn(s, true, github, by_) == s.(disabled := ProofLib.Filter((set_x: string) => !((set_x in [by_])), s.disabled))
{
}

lemma WalletSignInUsedIsFilter(s: WalletSignIn, challenge: int, signer: string, owners: Owners, open: bool, team: bool)
  ensures signIn(s, challenge, signer, owners, open, team).used == s.used + ProofLib.Filter((set_x: int) => !((set_x in s.used)), [challenge])
{
}

lemma WalletSignInSpends(s: WalletSignIn, challenge: int)
  requires !(challenge in s.used)
  ensures ProofLib.Filter((set_x: int) => !((set_x in s.used)), [challenge]) == [challenge]
{
  ProofLib.FilterCons((set_x: int) => !((set_x in s.used)), [challenge]);
  ProofLib.FilterNil((set_x: int) => !((set_x in s.used)), [challenge][1..]);
}

lemma issueChallenge_ensures(s: WalletSignIn, wallet: string)
  ensures (inv(s) ==> canIssueChallenge(s, wallet) ==> alwaysChallengesIssued(issueChallenge(s, wallet)))
  ensures (inv(s) ==> canIssueChallenge(s, wallet) ==> alwaysSessionsBounded(issueChallenge(s, wallet)))
  ensures (inv(s) ==> canIssueChallenge(s, wallet) ==> alwaysNoSessionWhileOff(issueChallenge(s, wallet)))
  ensures (inv(s) ==> canIssueChallenge(s, wallet) ==> stepOnlyOwnersTurnOn(s, "issueChallenge", issueChallenge(s, wallet)))
{
  if inv(s) && canIssueChallenge(s, wallet) {
    var after := issueChallenge(s, wallet);
    var c := Challenge((s.lastChallenge + 1), wallet, (s.now + challengeLifetime));
    assert after.challenges == s.challenges + [c];
    forall d | d in after.challenges
      ensures d.id > 0 && d.id <= after.lastChallenge && d.wallet != ""
    {
      if d != c {
        assert d in s.challenges;
      }
    }
    WalletSignInDisabledKept(s, "issueChallenge", after);
  }
}

lemma signIn_ensures(s: WalletSignIn, challenge: int, signer: string, owners: Owners, open: bool, team: bool)
  ensures (inv(s) ==> canSignIn(s, challenge, signer) ==> alwaysChallengesIssued(signIn(s, challenge, signer, owners, open, team)))
  ensures (inv(s) ==> canSignIn(s, challenge, signer) ==> alwaysSessionsBounded(signIn(s, challenge, signer, owners, open, team)))
  ensures (inv(s) ==> canSignIn(s, challenge, signer) ==> alwaysNoSessionWhileOff(signIn(s, challenge, signer, owners, open, team)))
  ensures (inv(s) ==> canSignIn(s, challenge, signer) ==> stepOnlyOwnersTurnOn(s, "signIn", signIn(s, challenge, signer, owners, open, team)))
{
  if inv(s) && canSignIn(s, challenge, signer) {
    var after := signIn(s, challenge, signer, owners, open, team);
    var actor := admitted(s, owners, open, team);
    var c :| c in s.challenges && c.id == challenge && c.wallet == signer && s.now < c.expiresAt;
    assert challenge > 0 && challenge <= s.lastChallenge;
    WalletSignInUsedIsFilter(s, challenge, signer, owners, open, team);
    WalletSignInSpends(s, challenge);
    assert after.used == s.used + [challenge];
    assert after.challenges == s.challenges && after.lastChallenge == s.lastChallenge && after.disabled == s.disabled && after.now == s.now;
    assert alwaysChallengesIssued(after);
    if actor == "" {
      assert after.sessions == s.sessions && after.lastSession == s.lastSession;
    } else {
      var n := WalletSession((s.lastSession + 1), actor, signer, challenge, (s.now + walletSessionLifetime));
      assert after.sessions == s.sessions + [n] && after.lastSession == s.lastSession + 1;
      assert !(actor in s.disabled);
      forall x | x in after.sessions
        ensures x.id > 0 && x.id <= after.lastSession && x.actor != "" && x.wallet != "" && x.challenge > 0 && x.challenge <= after.lastChallenge && x.challenge in after.used && x.expiresAt <= after.now + walletSessionLifetime
        ensures !(x.actor in after.disabled)
      {
        if x != n {
          assert x in s.sessions;
        }
      }
    }
    WalletSignInDisabledKept(s, "signIn", after);
  }
}

lemma signOut_ensures(s: WalletSignIn, session: int, by_: string)
  ensures (inv(s) ==> canSignOut(s, session, by_) ==> alwaysChallengesIssued(signOut(s, session, by_)))
  ensures (inv(s) ==> canSignOut(s, session, by_) ==> alwaysSessionsBounded(signOut(s, session, by_)))
  ensures (inv(s) ==> canSignOut(s, session, by_) ==> alwaysNoSessionWhileOff(signOut(s, session, by_)))
  ensures (inv(s) ==> canSignOut(s, session, by_) ==> stepOnlyOwnersTurnOn(s, "signOut", signOut(s, session, by_)))
{
  if inv(s) && canSignOut(s, session, by_) {
    var after := signOut(s, session, by_);
    assert after.sessions == ProofLib.Filter((x: WalletSession) => (x.id != session), s.sessions);
    WalletSignInFilterIn((x: WalletSession) => (x.id != session), s.sessions);
    WalletSignInNarrowed(s, after);
    WalletSignInDisabledKept(s, "signOut", after);
  }
}

lemma advanceTime_ensures(s: WalletSignIn, elapsed: int)
  ensures (inv(s) ==> canAdvanceTime(s, elapsed) ==> alwaysChallengesIssued(advanceTime(s, elapsed)))
  ensures (inv(s) ==> canAdvanceTime(s, elapsed) ==> alwaysSessionsBounded(advanceTime(s, elapsed)))
  ensures (inv(s) ==> canAdvanceTime(s, elapsed) ==> alwaysNoSessionWhileOff(advanceTime(s, elapsed)))
  ensures (inv(s) ==> canAdvanceTime(s, elapsed) ==> stepOnlyOwnersTurnOn(s, "advanceTime", advanceTime(s, elapsed)))
{
  if inv(s) && canAdvanceTime(s, elapsed) {
    var after := advanceTime(s, elapsed);
    WalletSignInNarrowed(s, after);
    WalletSignInDisabledKept(s, "advanceTime", after);
  }
}

lemma purgeExpired_ensures(s: WalletSignIn)
  ensures (inv(s) ==> canPurgeExpired(s) ==> alwaysChallengesIssued(purgeExpired(s)))
  ensures (inv(s) ==> canPurgeExpired(s) ==> alwaysSessionsBounded(purgeExpired(s)))
  ensures (inv(s) ==> canPurgeExpired(s) ==> alwaysNoSessionWhileOff(purgeExpired(s)))
  ensures (inv(s) ==> canPurgeExpired(s) ==> stepOnlyOwnersTurnOn(s, "purgeExpired", purgeExpired(s)))
{
  if inv(s) && canPurgeExpired(s) {
    var after := purgeExpired(s);
    assert after.sessions == ProofLib.Filter((x: WalletSession) => (s.now < x.expiresAt), s.sessions);
    assert after.challenges == ProofLib.Filter((c: Challenge) => (s.now < c.expiresAt), s.challenges);
    WalletSignInFilterIn((x: WalletSession) => (s.now < x.expiresAt), s.sessions);
    WalletSignInFilterIn((c: Challenge) => (s.now < c.expiresAt), s.challenges);
    WalletSignInNarrowed(s, after);
    WalletSignInDisabledKept(s, "purgeExpired", after);
  }
}

lemma closeAccount_ensures(s: WalletSignIn, actor: string)
  ensures (inv(s) ==> canCloseAccount(s, actor) ==> alwaysChallengesIssued(closeAccount(s, actor)))
  ensures (inv(s) ==> canCloseAccount(s, actor) ==> alwaysSessionsBounded(closeAccount(s, actor)))
  ensures (inv(s) ==> canCloseAccount(s, actor) ==> alwaysNoSessionWhileOff(closeAccount(s, actor)))
  ensures (inv(s) ==> canCloseAccount(s, actor) ==> stepOnlyOwnersTurnOn(s, "closeAccount", closeAccount(s, actor)))
{
  if inv(s) && canCloseAccount(s, actor) {
    var after := closeAccount(s, actor);
    WalletSignInWithout(actor, s);
    WalletSignInNarrowed(s, after);
    WalletSignInDisabledKept(s, "closeAccount", after);
  }
}

lemma setWalletSignIn_ensures(s: WalletSignIn, allow: bool, github: bool, by_: string)
  ensures (inv(s) ==> canSetWalletSignIn(s, allow, github, by_) ==> alwaysChallengesIssued(setWalletSignIn(s, allow, github, by_)))
  ensures (inv(s) ==> canSetWalletSignIn(s, allow, github, by_) ==> alwaysSessionsBounded(setWalletSignIn(s, allow, github, by_)))
  ensures (inv(s) ==> canSetWalletSignIn(s, allow, github, by_) ==> alwaysNoSessionWhileOff(setWalletSignIn(s, allow, github, by_)))
  ensures (inv(s) ==> canSetWalletSignIn(s, allow, github, by_) ==> stepOnlyOwnersTurnOn(s, "setWalletSignIn", setWalletSignIn(s, allow, github, by_)))
{
  if inv(s) && canSetWalletSignIn(s, allow, github, by_) {
    var after := setWalletSignIn(s, allow, github, by_);
    if allow {
      WalletSignInTurnOnIsFilter(s, github, by_);
      WalletSignInFilterIn((set_x: string) => !((set_x in [by_])), s.disabled);
      WalletSignInNarrowed(s, after);
    } else {
      WalletSignInTurnOffIsFilter(s, github, by_);
      WalletSignInTurnOff(s, by_, after);
    }
  }
}

lemma disableFor_ensures(s: WalletSignIn, actor: string, admin: bool, by_: string)
  ensures (inv(s) ==> canDisableFor(s, actor, admin, by_) ==> alwaysChallengesIssued(disableFor(s, actor, admin, by_)))
  ensures (inv(s) ==> canDisableFor(s, actor, admin, by_) ==> alwaysSessionsBounded(disableFor(s, actor, admin, by_)))
  ensures (inv(s) ==> canDisableFor(s, actor, admin, by_) ==> alwaysNoSessionWhileOff(disableFor(s, actor, admin, by_)))
  ensures (inv(s) ==> canDisableFor(s, actor, admin, by_) ==> stepOnlyOwnersTurnOn(s, "disableFor", disableFor(s, actor, admin, by_)))
{
  if inv(s) && canDisableFor(s, actor, admin, by_) {
    var after := disableFor(s, actor, admin, by_);
    WalletSignInDisableForIsFilter(s, actor, admin, by_);
    WalletSignInTurnOff(s, actor, after);
    WalletSignInDisabledKept(s, "disableFor", after);
  }
}
