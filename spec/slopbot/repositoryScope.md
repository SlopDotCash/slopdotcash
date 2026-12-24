# Slopbot repository identity and review scope

PRD sections 5 and 8 limit Slopbot to registered repositories, keep security
review for paused, flagged, quarantined and banned projects, and give a
retired project no new review. CLAUDE.md requires permanent repository and
actor IDs. Source is `workers/slopbot/registry.ts`,
`src/lib/project-capabilities.mjs` and `backend/notifications/events.ts`
(`projectsServedByInstallation`) at the pinned development revision.

This library derives one scope from a typed registry observation. The
[project registry](../backend/projects.md) and the
[enforcement record](../security/enforcement.md) own the facts. The
project composition supplies them as a `RegistryObservation` read from the
live D1 registry, never from a webhook payload or the release snapshot. The
[webhook](./webhookDelivery.md), [routing](./routing.md),
[value requests](./valueRequests.md) and
[historical import](./historicalImport.md) units consume the derived scope.

## Story: A repository answers only to its permanent identity

### A current path lookup must also match the permanent repository ID

The registry looks a repository up by its current lowercase `owner/repo`
path. The path names a candidate, and the permanent GitHub repository ID
decides. The first repository's ID is the project authority. An appended
repository carries its own ID. A former path kept as an alias is history.
It never authorizes review of whatever repository now holds that name.
A renamed or transferred repository is reviewed only after an immutable
project revision records its new current path. Until then it is
unregistered for review, and its history remains readable by permanent ID.
After that revision, a value request queued under the former path is read
under the current path when its own permanent repository ID is the
registered one, and a parked one resumes in rotation. A request at the
former path from any other repository stays unregistered (operator
decision, 3 December 2026).

```quint
import installation as I from "./installation"
type Restriction = Clear | Quarantined | Banned | RestrictionUnknown
type FlagState = NotFlagged | Flagged | FlagUnknown
type Retirement = NotRetired | OwnerRetired | RestrictionRetired | RetirementProofUnavailable
type LookupMatch = NoRow | CurrentPath | AliasOnly
type RegistryObservation = { lookup: LookupMatch, registeredId: int, observedId: int, rowActive: bool,
  manifestActive: bool, retirement: Retirement, restriction: Restriction, flags: FlagState }
type Scope = Unregistered | Contributor | SecurityOnly | ReversalOnly
pure def identityMatches(o: RegistryObservation): bool =
  o.lookup == CurrentPath and o.registeredId > 0 and o.observedId == o.registeredId
pure def lawReusedNameIsUnregistered(o: RegistryObservation): bool =
  (o.lookup == CurrentPath and o.observedId != o.registeredId) implies not(identityMatches(o))
pure def lawAliasNeverIdentifies(o: RegistryObservation): bool =
  o.lookup == AliasOnly implies not(identityMatches(o))
```

### Scope follows registration, status, retirement and restriction in a fixed order

Contributor scope needs an active row, an active manifest, no retirement,
a clear restriction and no flag pause. Both the D1 row status and the
manifest status must say active. A paused, flagged or restricted project
keeps security-only review while it stays listed. A quarantine or ban that
retired the listing keeps security-only review. Only an owner's retirement
ends review. Missing revision proof for a retirement counts as the owner's
retirement, which is the fail-safe direction. A retired project still
permits the reversal of an existing debit through an appeal, a maintainer
reopen or a moderator decision, and nothing else.

```quint
pure def contributorOpen(o: RegistryObservation): bool =
  o.rowActive and o.manifestActive and o.retirement == NotRetired and o.restriction == Clear
    and o.flags == NotFlagged
pure def securityOpen(o: RegistryObservation): bool =
  o.retirement == NotRetired or o.retirement == RestrictionRetired
pure def slopbotScope(o: RegistryObservation): Scope =
  if (not(identityMatches(o))) Unregistered
  else if (contributorOpen(o)) Contributor
  else if (securityOpen(o)) SecurityOnly
  else ReversalOnly
pure def mayAssessValue(scope: Scope): bool = scope == Contributor
pure def mayReview(scope: Scope): bool = scope == Contributor or scope == SecurityOnly
pure def mayReverseOnly(scope: Scope): bool = scope == ReversalOnly
pure def lawUnregisteredHasNoAuthority(o: RegistryObservation): bool =
  not(identityMatches(o)) implies (slopbotScope(o) == Unregistered and not(mayReview(slopbotScope(o)))
    and not(mayReverseOnly(slopbotScope(o))))
pure def lawPausedIsSecurityOnly(o: RegistryObservation): bool =
  (identityMatches(o) and o.retirement == NotRetired and (not(o.rowActive) or not(o.manifestActive)))
    implies slopbotScope(o) == SecurityOnly
pure def lawRowAndManifestMustAgree(o: RegistryObservation): bool =
  (o.rowActive != o.manifestActive) implies slopbotScope(o) != Contributor
pure def lawRestrictionRetiredKeepsSecurity(o: RegistryObservation): bool =
  (identityMatches(o) and o.retirement == RestrictionRetired) implies slopbotScope(o) == SecurityOnly
pure def lawOwnerRetiredReversalOnly(o: RegistryObservation): bool =
  (identityMatches(o) and o.retirement == OwnerRetired) implies slopbotScope(o) == ReversalOnly
pure def lawMissingRetirementProofFailsSafe(o: RegistryObservation): bool =
  (identityMatches(o) and o.retirement == RetirementProofUnavailable) implies slopbotScope(o) == ReversalOnly
pure def lawUnknownRestrictionOrFlagIsNotContributor(o: RegistryObservation): bool =
  (o.restriction == RestrictionUnknown or o.flags == FlagUnknown) implies slopbotScope(o) != Contributor
pure def lawOnlyContributorScopeAssessesValue(o: RegistryObservation): bool =
  mayAssessValue(slopbotScope(o)) iff (identityMatches(o) and contributorOpen(o))
```

### Installed, public and registered are separate conditions

A review, a value assessment and a GitHub write each need the derived scope
and an active installation of the exact repository, and the repository must
be public. The installation row is the [installation](./installation.md)
machine's own state. Visibility and coverage come from GitHub's repository
read through that installation's token, which the shell performs: a
repository the token cannot read is not covered, and an unreadable
visibility is unknown, which never counts as public. Installation access
alone never authorizes review. Registration alone never proves
installation. A repository transferred to another account needs that
account's installation to be active. A public repository with no project whose
maintainer turned on the [card gate](./cardGate.md) gets its advisory review
under that gate alone, and no scope here.

```quint
type Visibility = PublicRepo | PrivateRepo | VisibilityUnknown
type Authority = { scope: Scope, install: I::Installation, tokenReadsRepository: bool, visibility: Visibility }
pure def installed(a: Authority): bool = I::active(a.install) and a.tokenReadsRepository and a.visibility == PublicRepo
pure def mayWrite(a: Authority): bool = mayReview(a.scope) and installed(a)
pure def mayValue(a: Authority): bool = mayAssessValue(a.scope) and installed(a)
pure def lawInstallationAloneNeverAuthorizes(a: Authority): bool =
  a.scope == Unregistered implies not(mayWrite(a)) and not(mayValue(a))
pure def lawInactiveInstallationNeverAuthorizes(a: Authority): bool =
  not(I::active(a.install)) implies not(mayWrite(a)) and not(mayValue(a))
pure def lawOnlyPublicRepositoryAuthorizes(a: Authority): bool =
  a.visibility != PublicRepo implies not(mayWrite(a)) and not(mayValue(a))
```

### Samples cover each lookup, retirement and restriction

```quint
pure val activeObservation: RegistryObservation = { lookup: CurrentPath, registeredId: 1, observedId: 1,
  rowActive: true, manifestActive: true, retirement: NotRetired, restriction: Clear, flags: NotFlagged }
pure val oValues = Set(activeObservation, { ...activeObservation, observedId: 2 },
  { ...activeObservation, lookup: AliasOnly }, { ...activeObservation, lookup: NoRow, registeredId: 0 },
  { ...activeObservation, rowActive: false }, { ...activeObservation, manifestActive: false },
  { ...activeObservation, retirement: OwnerRetired }, { ...activeObservation, retirement: RestrictionRetired },
  { ...activeObservation, retirement: RetirementProofUnavailable }, { ...activeObservation, restriction: Banned },
  { ...activeObservation, restriction: RestrictionUnknown }, { ...activeObservation, flags: Flagged },
  { ...activeObservation, flags: FlagUnknown })
pure val activeInstall: I::Installation = { ...I::initial, known: true, sourceTime: 1 }
pure val fullAuthority: Authority = { scope: Contributor, install: activeInstall, tokenReadsRepository: true,
  visibility: PublicRepo }
pure val aValues = Set(fullAuthority, { ...fullAuthority, scope: Unregistered },
  { ...fullAuthority, scope: SecurityOnly }, { ...fullAuthority, scope: ReversalOnly },
  { ...fullAuthority, install: { ...activeInstall, suspended: true } }, { ...fullAuthority, install: I::initial },
  { ...fullAuthority, tokenReadsRepository: false }, { ...fullAuthority, visibility: PrivateRepo },
  { ...fullAuthority, visibility: VisibilityUnknown })
```

## Story: A gate-only Marketplace installation enforces the submission deposit without a pool or Points

> As a maintainer who installed Slopbot from GitHub Marketplace without registering a pool project, I want Slopbot to require the refundable submission deposit and run the review screen on outside pull requests, while keeping my repository out of pools and Points payouts.

### Gate-only mode applies only to an active Marketplace installation of an unregistered repository, with no pool or Points

A registered pool project keeps its derived registry scope (`ScopeContributor`,
`ScopeSecurityOnly`, or `ScopeReversalOnly`) and is never downgraded to or
overridden by gate-only mode, so paused, flagged, quarantined, banned and
retired pool projects retain their exact enforcement boundaries. When a
repository is not registered as a pool project (`Unregistered`), gate-only
mode (`ScopeGateOnly`) applies only while all of these hold: the GitHub App
installation is active, the installation token reads the repository, gate-only
mode is enabled for the repository, the owning account is not restricted, and
the active Marketplace plan covers the repository's visibility. The free plan
covers public repositories only; a paid organization plan covers public
repositories and private repositories owned by an organization account. An
unknown visibility never authorizes gate-only mode. Gate-only mode authorizes
the submission deposit gate (`mayGateFee`) and the advisory review screen
(`mayReviewScreen`), and never authorizes pool participation
(`mayParticipateInPool`) or Points scoring (`mayScorePoints`). A gate-only
repository does not undergo the pool admission scan because it has no pool,
no public listing, no Points payout and no automatic closure; if it later
registers a pool project, normal pool admission and registry scope apply.

```quint
type MarketplacePlan = NoPlan | FreePlan | PaidOrgPlan
type EffectiveScope = ScopeUnregistered | ScopeContributor | ScopeSecurityOnly | ScopeReversalOnly | ScopeGateOnly
type GateOnlyObservation = { registry: RegistryObservation, install: I::Installation, tokenReadsRepository: bool,
  visibility: Visibility, plan: MarketplacePlan, gateEnabled: bool, orgAccount: bool, accountRestricted: bool }
pure def planCoversVisibility(plan: MarketplacePlan, visibility: Visibility, orgAccount: bool): bool =
  if (plan == FreePlan) visibility == PublicRepo
  else if (plan == PaidOrgPlan) (visibility == PublicRepo or (visibility == PrivateRepo and orgAccount))
  else false
pure def gateOnlyAuthorized(g: GateOnlyObservation): bool =
  I::active(g.install) and g.tokenReadsRepository and g.gateEnabled and not(g.accountRestricted)
    and planCoversVisibility(g.plan, g.visibility, g.orgAccount)
pure def effectiveScope(g: GateOnlyObservation): EffectiveScope =
  val base = slopbotScope(g.registry)
  if (base == Contributor) ScopeContributor
  else if (base == SecurityOnly) ScopeSecurityOnly
  else if (base == ReversalOnly) ScopeReversalOnly
  else if (gateOnlyAuthorized(g)) ScopeGateOnly
  else ScopeUnregistered
pure def mayGateFee(s: EffectiveScope): bool = s == ScopeContributor or s == ScopeGateOnly
pure def mayReviewScreen(s: EffectiveScope): bool = s == ScopeContributor or s == ScopeSecurityOnly or s == ScopeGateOnly
pure def mayParticipateInPool(s: EffectiveScope): bool = s == ScopeContributor
pure def mayScorePoints(s: EffectiveScope): bool = s == ScopeContributor
pure def lawGateOnlyNeverParticipatesInPool(g: GateOnlyObservation): bool =
  effectiveScope(g) == ScopeGateOnly implies
    (not(mayParticipateInPool(effectiveScope(g))) and not(mayScorePoints(effectiveScope(g)))
      and mayGateFee(effectiveScope(g)) and mayReviewScreen(effectiveScope(g)))
pure def lawGateOnlyRequiresFeeGateAndActiveInstall(g: GateOnlyObservation): bool =
  effectiveScope(g) == ScopeGateOnly implies
    (I::active(g.install) and g.tokenReadsRepository and g.gateEnabled and not(g.accountRestricted)
      and g.plan != NoPlan)
pure def lawFreePlanIsPublicOnly(g: GateOnlyObservation): bool =
  (slopbotScope(g.registry) == Unregistered and g.plan == FreePlan and g.visibility != PublicRepo) implies
    effectiveScope(g) == ScopeUnregistered
pure def lawPaidOrgPlanPrivateRequiresOrg(g: GateOnlyObservation): bool =
  (slopbotScope(g.registry) == Unregistered and g.plan == PaidOrgPlan and g.visibility == PrivateRepo
    and not(g.orgAccount)) implies effectiveScope(g) == ScopeUnregistered
pure def lawUnknownVisibilityNeverGateOnly(g: GateOnlyObservation): bool =
  (slopbotScope(g.registry) == Unregistered and g.visibility == VisibilityUnknown) implies
    effectiveScope(g) == ScopeUnregistered
pure def lawRegisteredProjectNeverDowngradedToGateOnly(g: GateOnlyObservation): bool =
  slopbotScope(g.registry) != Unregistered implies effectiveScope(g) != ScopeGateOnly
pure def lawRestrictedAccountNeverGateOnly(g: GateOnlyObservation): bool =
  (slopbotScope(g.registry) == Unregistered and g.accountRestricted) implies effectiveScope(g) == ScopeUnregistered
pure val unregisteredObservation: RegistryObservation = { ...activeObservation, lookup: NoRow, registeredId: 0 }
pure val gateOnlyBase: GateOnlyObservation = { registry: unregisteredObservation, install: activeInstall,
  tokenReadsRepository: true, visibility: PublicRepo, plan: FreePlan, gateEnabled: true, orgAccount: false,
  accountRestricted: false }
pure val gValues = Set(gateOnlyBase,
  { ...gateOnlyBase, registry: activeObservation },
  { ...gateOnlyBase, registry: { ...activeObservation, rowActive: false } },
  { ...gateOnlyBase, registry: { ...activeObservation, retirement: OwnerRetired } },
  { ...gateOnlyBase, plan: NoPlan },
  { ...gateOnlyBase, plan: PaidOrgPlan, visibility: PrivateRepo, orgAccount: true },
  { ...gateOnlyBase, plan: PaidOrgPlan, visibility: PrivateRepo, orgAccount: false },
  { ...gateOnlyBase, visibility: PrivateRepo },
  { ...gateOnlyBase, visibility: VisibilityUnknown },
  { ...gateOnlyBase, gateEnabled: false },
  { ...gateOnlyBase, accountRestricted: true },
  { ...gateOnlyBase, install: { ...activeInstall, suspended: true } },
  { ...gateOnlyBase, tokenReadsRepository: false })
```
