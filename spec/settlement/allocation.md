# Full-width largest-remainder allocation

PRD sections 6 and 7 require exact integer shares and permanent actor-ID tie breaking. Both the pool and every accepted-work weight use arbitrary-length Amount limbs. Collection indices use JavaScript integers while ranks and monetary remainders remain Amount values. This is the canonical full-width monetary allocation algorithm.

## Story: Allocate the complete monthly pool without losing or creating units

### A positive pool requires unique actors and positive accepted-work weight

Every listed recipient has positive accepted-work weight; a zero-weight entry
makes the list invalid, so it can never carry a zero share. An empty recipient
list is valid only for a zero pool. It produces no obligations.

```quint
import money as M from "./money"
type Weight = { actor: int, weight: M::Amount }
type Share = { actor: int, amount: M::Amount }
type Portion = { actor: int, floor: M::Amount, remainder: M::Amount }
pure def totalWeight(weights: List[Weight]): M::Amount =
  if (weights.length() == 1) weights[0].weight
  else weights.foldl(M::zero, (total, recipient) => M::addAmounts(total, recipient.weight))
pure def validWeights(weights: List[Weight]): bool = weights.length() > 0
  and weights.every(recipient => recipient.actor > 0 and M::validAmount(recipient.weight) and M::positiveAmount(recipient.weight)
    and weights.select(other => other.actor == recipient.actor).length() == 1)
  and M::positiveAmount(totalWeight(weights))
pure def canAllocate(total: M::Amount, weights: List[Weight]): bool = M::validAmount(total) and
  (validWeights(weights) or (weights.length() == 0 and M::equalAmounts(total, M::zero)))
```

### Each floor and remainder comes from full-width multiplication and division

```quint
pure def weightedPortion(total: M::Amount, weightedRecipient: Weight, denominator: M::Amount): Portion =
  val divided = M::divideAmounts(M::multiplyAmounts(total, weightedRecipient.weight), denominator)
  { actor: weightedRecipient.actor, floor: divided.quotient, remainder: divided.remainder }
pure def portionTotal(portions: List[Portion]): M::Amount = portions.foldl(M::zero, (sum, p) => M::addAmounts(sum, p.floor))
pure def portionBefore(a: Portion, b: Portion): bool =
  M::compareAmounts(a.remainder, b.remainder) > 0 or (M::equalAmounts(a.remainder, b.remainder) and a.actor < b.actor)
pure def remainderRank(rankedPortion: Portion, portions: List[Portion]): M::Amount =
  portions.foldl(M::zero, (rank, other) => if (portionBefore(other, rankedPortion)) M::addAmounts(rank, List(1)) else rank)

```

### The largest remainders receive the remaining units exactly once

Each quotient and remainder is computed once and retained through ranking. A rank is counted directly into limb form before comparison with the unallocated amount. A sole eligible recipient receives the whole pool. No monetary value is converted back to a JavaScript number. Invalid weights return an empty allocation and cannot be committed.

```quint
pure def allocateAmounts(total: M::Amount, weights: List[Weight]): List[Share] =
  val admitted = canAllocate(total, weights)
  val denominator = if (admitted) totalWeight(weights) else M::zero
  val portions = if (admitted and weights.length() > 1) weights.listMap(recipient => weightedPortion(total, recipient, denominator)) else List()
  val remaining = if (admitted) M::subtractAmounts(total, portionTotal(portions)) else M::zero
  if (admitted and weights.length() == 1) weights.listMap(recipient => { actor: recipient.actor, amount: total })
  else if (admitted) portions.listMap(recipient => {
    actor: recipient.actor,
    amount: M::addAmounts(recipient.floor,
      if (M::compareAmounts(remainderRank(recipient, portions), remaining) < 0) List(1) else M::zero)
  }) else List()
pure def allocatedTotal(shares: List[Share]): M::Amount = shares.foldl(M::zero, (sum, share) => M::addAmounts(sum, share.amount))
pure def canCommitAllocation(total: M::Amount, weights: List[Weight]): bool = canAllocate(total, weights)
  and M::equalAmounts(allocatedTotal(allocateAmounts(total, weights)), total)
pure val totalValues = Set(List(0), List(1), List(10), List(0, 1))
pure val weightsValues = Set(List(), List({ actor: 1, weight: List(1) }),
  List({ actor: 1, weight: List(1) }, { actor: 2, weight: List(3) }),
  List({ actor: 2, weight: List(5, 1) }, { actor: 1, weight: List(5, 1) }, { actor: 3, weight: List(1) }),
  List({ actor: 1, weight: List(1) }, { actor: 3, weight: List(0) }),
  List({ actor: 1, weight: List(1) }, { actor: 3, weight: List(1, 0) }))
pure def lawAllocatedSharesValid(total: M::Amount, weights: List[Weight]): bool =
  canAllocate(total, weights) implies allocateAmounts(total, weights).every(s => M::validAmount(s.amount))
pure def lawAllocationConserves(total: M::Amount, weights: List[Weight]): bool = canAllocate(total, weights) implies
  M::equalAmounts(allocatedTotal(allocateAmounts(total, weights)), total)
pure def lawSingleRecipient(total: M::Amount, actor: int): bool = (M::validAmount(total) and actor > 0) implies
  M::equalAmounts(allocateAmounts(total, List({ actor: actor, weight: List(1) })).nthOr(0, { actor: actor, amount: M::zero }).amount, total)
pure val actorValues = Set(0, 1, 2)
```

### Each share is its quota rounded down, or one unit more

The quota of a recipient is the whole-unit quotient of the pool times its
weight over the total weight; a sole recipient's quota is the whole pool.
Every share is a listed recipient's, and equals that quota or one more base
unit.

```quint
pure def quota(total: M::Amount, recipient: Weight, weights: List[Weight]): M::Amount =
  if (weights.length() == 1) total
  else M::divideAmounts(M::multiplyAmounts(total, recipient.weight), totalWeight(weights)).quotient
pure def withinOneUnit(amount: M::Amount, base: M::Amount): bool =
  M::equalAmounts(amount, base) or M::equalAmounts(amount, M::addAmounts(base, List(1)))
pure def lawShareWithinOneOfQuota(total: M::Amount, weights: List[Weight]): bool = canAllocate(total, weights) implies
  allocateAmounts(total, weights).every(s => weights.some(w => w.actor == s.actor and withinOneUnit(s.amount, quota(total, w, weights))))
```

### Equal weights favour the lower actor ID

Two recipients with the same weight have the same quota and remainder, so a
leftover unit reaches the higher actor ID only after the lower one.

```quint
pure def lawTieFavorsLowerActor(total: M::Amount, weights: List[Weight], lower: Weight, higher: Weight): bool =
  (canAllocate(total, weights) and weights.includes(lower) and weights.includes(higher)
    and M::equalAmounts(lower.weight, higher.weight) and lower.actor < higher.actor) implies
    allocateAmounts(total, weights).every(a => allocateAmounts(total, weights).every(b =>
      (a.actor == lower.actor and b.actor == higher.actor) implies M::compareAmounts(a.amount, b.amount) >= 0))
pure val lowerValues = Set({ actor: 1, weight: List(5, 1) }, { actor: 1, weight: List(1) })
pure val higherValues = Set({ actor: 2, weight: List(5, 1) }, { actor: 3, weight: List(1) }, { actor: 3, weight: List(1, 0) })
```
