# Wallet sign-in

A member whose GitHub account GitHub has flagged or suspended cannot sign in
with GitHub, although their wallet claims, reserved awards and Inbox are
intact. Wallet sign-in is a second way in (operator decision, 30 November
2026): a payout wallet the member has authorized, whose authorization was
already a signature by that wallet bound to the account
([wallets](./wallets.md), "A single consumption wins and authorization
rechecks the current claim"), signs a short sign-in message and opens a
one-hour wallet session. GitHub stays the identity work is credited to. A
wallet sign-in never creates an account, never changes the GitHub link and
never registers, replaces or authorizes a payout wallet by itself.

A wallet session uses the same `__Host-slop_points` cookie as a GitHub
session but is kept apart from the [account sessions](./accounts.md), in
`wallet_sessions`; every route that reads the account session therefore
treats it as signed out, and only the routes this spec lists also look it up.

`by` is the immutable actor of the caller's session (empty for none), which
the shell resolves from the cookie. Every other parameter is a verified fact,
never a request field: `signer` is the address the wallet verifier recovers
from the signature over the exact stored challenge message (EVM
`personal_sign` or Solana ed25519), empty when verification fails; `owners`
is read from the wallet registry as the accounts whose current authorized
payout claim, on any chain of the signer's family, is that address; `open`
is whether that account is open; `team` whether its GitHub ID is the
configured owner, an administrator or a moderator; `github` whether the
caller's session is a GitHub session; `admin` whether it is an
administrator's GitHub session.

## Story: Sign in with an authorized payout wallet when GitHub cannot vouch

> As a contributor whose GitHub account was flagged, I want to sign in with
> the payout wallet I already authorized, so that I can still see my payouts
> and Inbox and finish authorizing what I am owed.

### A sign-in challenge names one wallet, lasts five minutes and is used at most once

The shell issues a challenge for any well-formed EVM or Solana address,
without reading whether the address is registered, so a challenge reveals
nothing. The message commits the purpose, the site origin, the address, a
random nonce and the expiry. A signature is checked once: the first attempt
uses the challenge whatever its outcome, and a used or expired challenge
opens nothing.

```quint
type Owners = NoOwner | OneOwner({ actor: str }) | SharedAddress
type Challenge = { id: int, wallet: str, expiresAt: int }
type WalletSession = { id: int, actor: str, wallet: str, challenge: int, expiresAt: int }
type WalletSignIn = { now: int, challenges: List[Challenge], used: Set[int], sessions: List[WalletSession],
  disabled: Set[str], lastChallenge: int, lastSession: int }
pure val initial: WalletSignIn = { now: 1794614400, challenges: List(), used: Set(), sessions: List(), disabled: Set(),
  lastChallenge: 0, lastSession: 0 }
pure val challengeLifetime = 5 * 60
pure val walletSessionLifetime = 60 * 60
pure val walletValues = Set("0xabc", "SoLaNa")
pure val signerValues = Set("0xabc", "SoLaNa", "")
pure val challengeValues = Set(1, 2, 3)
pure val ownersValues = Set(NoOwner, OneOwner({ actor: "alice" }), OneOwner({ actor: "bob" }), SharedAddress)
pure val byValues = Set("", "alice", "bob")
pure val actorValues = Set("alice", "bob")
pure val weight_issueChallenge = 4
pure val weight_signIn = 4
pure def canIssueChallenge(s: WalletSignIn, wallet: str): bool = wallet != ""
pure def issueChallenge(s: WalletSignIn, wallet: str): WalletSignIn =
  { ...s, challenges: s.challenges.append({ id: s.lastChallenge + 1, wallet: wallet, expiresAt: s.now + challengeLifetime }),
    lastChallenge: s.lastChallenge + 1 }
pure def challengeSigned(s: WalletSignIn, challenge: int, signer: str): bool =
  not(s.used.contains(challenge)) and s.challenges.some(c => c.id == challenge and c.wallet == signer and s.now < c.expiresAt)
pure def alwaysChallengesIssued(s: WalletSignIn): bool =
  s.lastChallenge >= 0 and s.challenges.every(c => c.id > 0 and c.id <= s.lastChallenge and c.wallet != "")
    and s.used.forall(u => u > 0 and u <= s.lastChallenge)
```

### A signed challenge opens a wallet session only for the one open, non-team account that authorized that wallet and allows wallet sign-in

The signer must be the challenge's wallet. The session belongs to the single
account whose current authorized payout claim is that address; an address
authorized by no account or by more than one opens nothing. A closed
account, a team account and an account that turned wallet sign-in off get no
session. The session lasts exactly one hour and is the only change.

```quint
pure def canSignIn(s: WalletSignIn, challenge: int, signer: str): bool =
  signer != "" and challengeSigned(s, challenge, signer)
pure def admitted(s: WalletSignIn, owners: Owners, open: bool, team: bool): str = match owners {
  | OneOwner(owner) => if (owner.actor != "" and open and not(team) and not(s.disabled.contains(owner.actor))) owner.actor else ""
  | _ => ""
}
pure def signIn(s: WalletSignIn, challenge: int, signer: str, owners: Owners, open: bool, team: bool): WalletSignIn =
  val actor = admitted(s, owners, open, team)
  val spent = { ...s, used: s.used.union(Set(challenge)) }
  if (actor == "") spent
  else { ...spent, lastSession: s.lastSession + 1, sessions: s.sessions.append({ id: s.lastSession + 1,
    actor: actor, wallet: signer, challenge: challenge, expiresAt: s.now + walletSessionLifetime }) }
pure def alwaysSessionsBounded(s: WalletSignIn): bool = s.lastSession >= 0 and s.sessions.every(x =>
  x.id > 0 and x.id <= s.lastSession and x.actor != "" and x.wallet != ""
    and x.challenge > 0 and x.challenge <= s.lastChallenge and s.used.contains(x.challenge)
    and x.expiresAt <= s.now + walletSessionLifetime)
pure def alwaysNoSessionWhileOff(s: WalletSignIn): bool = s.sessions.every(x => not(s.disabled.contains(x.actor)))
pure def lawSharedOrTeamOpensNothing(s: WalletSignIn, owners: Owners, open: bool, team: bool): bool =
  (owners == SharedAddress or owners == NoOwner or team or not(open)) implies admitted(s, owners, open, team) == ""
pure def sometimesWalletSession(s: WalletSignIn): bool = s.sessions.length() > 0
pure def sometimesRefusedSignature(s: WalletSignIn): bool = s.used.size() > s.sessions.length()
```

## Story: Keep a wallet session to what a stolen wallet could not misuse

> As a member, I want a wallet session to show me my payouts and Inbox and
> let me authorize what I am owed, without letting whoever holds that wallet
> change my account.

### A wallet session reaches only Payouts, Inbox notices, payout authorization, vault binding consent, sign-out and the wallet sign-in switch

Payout reads, Inbox notice reads, payout-wallet authorization and vault
binding consent all serve the session's own account; authorization and
binding consent each still need a signature by the wallet itself. Every other
signed-in route, including registering or replacing a payout wallet, email,
X, referral names, account closure, project owner settings, security case
decisions and private report text, answers a wallet session as signed out.
A route admits a wallet session only when it is listed here.

```quint
type Area = PayoutsRead | InboxRead | PayoutAuthorization | BindingConsent | SignOut | WalletSignInSwitch
  | WalletRegistration | EmailSettings | XConnection | ReferralName | AccountClosure | OwnerSettings
  | SecurityDecisions | PrivateReports
pure def walletAdmits(area: Area): bool = match area {
  | PayoutsRead => true
  | InboxRead => true
  | PayoutAuthorization => true
  | BindingConsent => true
  | SignOut => true
  | WalletSignInSwitch => true
  | _ => false
}
pure def lawWalletSessionCannotChangeAccount(area: Area): bool =
  (area == WalletRegistration or area == EmailSettings or area == XConnection or area == ReferralName
    or area == AccountClosure or area == OwnerSettings or area == SecurityDecisions or area == PrivateReports)
    implies not(walletAdmits(area))
```

### A wallet session ends at its expiry, at sign-out or when the account closes

Sign-out deletes the caller's own wallet session. Closing an account, which
needs a GitHub session, deletes every wallet session of that account, and a
closed account cannot sign in with a wallet; reopening still needs GitHub.
The hourly identity job deletes expired wallet sessions and challenges.

```quint
pure def sessionLive(s: WalletSignIn, session: int): bool = s.sessions.some(x => x.id == session and s.now < x.expiresAt)
pure def without(actor: str, s: WalletSignIn): List[WalletSession] = s.sessions.select(x => x.actor != actor)
pure def canSignOut(s: WalletSignIn, session: int, by: str): bool =
  by != "" and s.sessions.some(x => x.id == session and x.actor == by)
pure def signOut(s: WalletSignIn, session: int, by: str): WalletSignIn =
  { ...s, sessions: s.sessions.select(x => x.id != session) }
pure def canCloseAccount(s: WalletSignIn, actor: str): bool = actor != ""
pure def closeAccount(s: WalletSignIn, actor: str): WalletSignIn = { ...s, sessions: without(actor, s) }
pure def canAdvanceTime(s: WalletSignIn, elapsed: int): bool = elapsed > 0
pure def advanceTime(s: WalletSignIn, elapsed: int): WalletSignIn = { ...s, now: s.now + elapsed }
pure val elapsedValues = Set(60, 3600)
pure def canPurgeExpired(s: WalletSignIn): bool = true
pure def purgeExpired(s: WalletSignIn): WalletSignIn =
  { ...s, sessions: s.sessions.select(x => s.now < x.expiresAt), challenges: s.challenges.select(c => s.now < c.expiresAt) }
pure def lawSignOutEndsOnlyOwnSession(s: WalletSignIn, session: int, by: str): bool =
  canSignOut(s, session, by) implies not(signOut(s, session, by).sessions.some(x => x.id == session))
pure def sometimesSignedOut(s: WalletSignIn): bool = s.lastSession > s.sessions.length()
```

## Story: Turn wallet sign-in off when a wallet is lost

> As a member, I want to stop my wallet from signing me in, and if I have
> lost GitHub too, to have Slop stop it for me without Slop being able to
> turn it back on.

### Wallet sign-in starts on; turning it on needs a GitHub session; turning it off works from either session and ends every wallet session

Every account allows wallet sign-in until its owner turns it off in Settings
(operator decision, 30 November 2026). Turning it off is allowed from a
GitHub or a wallet session and deletes every wallet session of the account at
once; turning it back on needs a GitHub session.

```quint
pure def canSetWalletSignIn(s: WalletSignIn, allow: bool, github: bool, by: str): bool =
  by != "" and (allow implies github)
pure def setWalletSignIn(s: WalletSignIn, allow: bool, github: bool, by: str): WalletSignIn =
  if (allow) { ...s, disabled: s.disabled.exclude(Set(by)) }
  else { ...s, disabled: s.disabled.union(Set(by)), sessions: without(by, s) }
pure def lawTurnOnNeedsGitHub(s: WalletSignIn, by: str): bool = not(canSetWalletSignIn(s, true, false, by))
pure def sometimesTurnedOff(s: WalletSignIn): bool = s.disabled.size() > 0
```

### An administrator can only turn a member's wallet sign-in off

A member who has lost both GitHub and the wallet asks Slop by email; an
administrator, signed in with GitHub, can turn that account's wallet sign-in
off and nothing else. No administrator path turns it on, adds a wallet or
changes a payout wallet.

```quint
pure def canDisableFor(s: WalletSignIn, actor: str, admin: bool, by: str): bool = admin and by != "" and actor != ""
pure def disableFor(s: WalletSignIn, actor: str, admin: bool, by: str): WalletSignIn =
  { ...s, disabled: s.disabled.union(Set(actor)), sessions: without(actor, s) }
pure def stepOnlyOwnersTurnOn(before: WalletSignIn, via: str, after: WalletSignIn): bool =
  before.disabled.exclude(after.disabled).size() > 0 implies via == "setWalletSignIn"
```
