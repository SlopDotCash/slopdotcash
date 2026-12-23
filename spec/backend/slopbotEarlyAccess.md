# Slopbot early access

Operator decision, 22 December 2026: before the [card
gate](../slopbot/cardGate.md) opened, `/slopbot` took the names of maintainers
who wanted Slopbot on a repository that has no Slop project. The page now opens
[setup](../slopbot/cardPages.md) instead, and the list is kept (operator
decision, 23 December 2026). `POST
/api/v1/slopbot-early-access` records one interest per member and repository
from the member's own signed-in browser session, with the arrival source of the
tab when it has one ([project creation](./projects.md) uses the same source).

## Story: Ask for Slopbot early access

> As a maintainer, I want to add my public repository to the Slopbot early
> access list so that I get it when it is ready, and nothing changes on my
> repository until then.

### A signed-in member joins once per public repository, and joining turns nothing on

The shell reads the repository once on GitHub, as [requested
repos](./repoRequests.md) does. A read that fails or is incomplete is
`NoAnswer`; a missing or private repository, a fork or an archived one is
`NoPublicRepo`; any other is `PublicRepo`. A member
holds at most 20 repositories on the list. Joining again with a repository
already held succeeds and changes nothing, so the first arrival source stands.
`ownsRepo` records whether GitHub's owner ID is the member's own; an
organization's repository is recorded without it and is not refused. Joining
writes one row and never writes to GitHub, installs Slopbot, creates a project
or starts a charge.

```quint
type JoinRead = PublicRepo | NoPublicRepo | NoAnswer
type JoinOutcome = Joined | RepoRefused | TryAgain | AtLimit
pure val signupLimit = 20
pure def joinOutcome(read: JoinRead, held: int, already: bool): JoinOutcome =
  if (read == NoAnswer) TryAgain
  else if (read == NoPublicRepo) RepoRefused
  else if (not(already) and held >= signupLimit) AtLimit
  else Joined
pure def ownsRepo(ownerId: int, by: int): bool = by > 0 and ownerId == by
pure def lawOnlyAPublicRepositoryJoins(read: JoinRead, held: int, already: bool): bool =
  joinOutcome(read, held, already) == Joined implies read == PublicRepo
pure def lawJoiningAgainIsNeverAtTheLimit(read: JoinRead, held: int): bool =
  joinOutcome(read, held, true) != AtLimit
pure def lawANewRepositoryStaysWithinTheLimit(read: JoinRead, held: int): bool =
  joinOutcome(read, held, false) == Joined implies held < signupLimit
pure def lawOnlyTheOwnerOwns(ownerId: int, by: int): bool = ownsRepo(ownerId, by) implies ownerId == by
pure val readValues = Set(PublicRepo, NoPublicRepo, NoAnswer)
pure val heldValues = Set(0, 1, 19, 20, 21)
pure val ownerIdValues = Set(0, 101, 202)
pure val byValues = Set(0, 101, 202)
```
