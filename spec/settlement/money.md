# Exact asset amounts

This library serves PRD sections 2, 6 and 12. Values are arbitrary-length little-endian base-1000 limbs. A limb arithmetic operation stays within the JavaScript safe-integer range. The representation preserves integer token amounts above 2^53 without converting a balance to a floating-point number. Trailing zero limbs are permitted and equality compares value. Network, asset and decimals remain separate identity facts. RPC decoding and decimal rendering require later shell conformance.

## Story: Preserve every base unit

### Every amount contains only integer limbs from zero through 999

```quint
type Amount = List[int]
type CompareFold = { index: int, comparison: int }
type AddFold = { index: int, carry: int, digits: Amount }
type SubtractFold = { index: int, borrow: int, digits: Amount }
type SafeConversion = { remaining: int, digits: Amount }
type ScaleFold = { carry: int, digits: Amount }
type ProductFold = { prefix: Amount, product: Amount }
type Division = { quotient: Amount, remainder: Amount }
pure val zero: Amount = List(0)
pure def validAmount(a: Amount): bool = a.length() > 0 and a.every(x => x >= 0 and x < 1000)
pure def smallAmount(n: int): Amount =
  val converted = List(0, 0, 0, 0, 0, 0).foldl({ remaining: n, digits: List() }, (acc, ignored) => {
    remaining: acc.remaining / 1000, digits: acc.digits.append(acc.remaining % 1000)
  })
  if (n < 0) zero else converted.digits
pure def compareAmounts(a: Amount, b: Amount): int =
  val longest = if (a.length() >= b.length()) a else b
  val result = longest.foldl({ index: 0, comparison: 0 }, (acc, ignored) => {
    index: acc.index + 1,
    comparison: if (a.nthOr(acc.index, 0) == b.nthOr(acc.index, 0)) acc.comparison
      else if (a.nthOr(acc.index, 0) > b.nthOr(acc.index, 0)) 1 else -1
  })
  result.comparison
pure def equalAmounts(a: Amount, b: Amount): bool = compareAmounts(a, b) == 0
pure def positiveAmount(a: Amount): bool = compareAmounts(a, zero) > 0
pure def lawEqualReflexive(a: Amount): bool = equalAmounts(a, a)
```

### Equivalent padded amounts have the same order against every other amount

Trailing zero digits carry no value. Equality is symmetric, and replacing one
operand with an equivalent padded representation preserves both orders of a
comparison and every equality result. Every valid value is at least zero.

```quint
pure def lawEqualSymmetric(a: Amount, b: Amount): bool = equalAmounts(a, b) == equalAmounts(b, a)
pure def lawEqualOrder(a: Amount, b: Amount, c: Amount): bool = equalAmounts(a, b) implies
  compareAmounts(a, c) == compareAmounts(b, c) and compareAmounts(c, a) == compareAmounts(c, b)
pure def lawEqualSubstitution(a: Amount, b: Amount, c: Amount): bool = equalAmounts(a, b) implies
  (equalAmounts(a, c) == equalAmounts(b, c)) and (equalAmounts(c, a) == equalAmounts(c, b))
pure def lawZeroOrder(a: Amount): bool = validAmount(a) implies
  compareAmounts(a, zero) >= 0 and compareAmounts(zero, a) <= 0
```

### Addition carries each limb and subtraction borrows each limb

Subtraction is used only after the caller establishes that the minuend covers the subtrahend. These operations impose no asset-decimal convention. An invalid incoming limb vector is refused before a financial transition.

```quint
pure def addAmounts(a: Amount, b: Amount): Amount =
  val longest = if (a.length() >= b.length()) a else b
  val result = longest.foldl({ index: 0, carry: 0, digits: List() }, (acc, ignored) => {
    index: acc.index + 1,
    carry: (a.nthOr(acc.index, 0) + b.nthOr(acc.index, 0) + acc.carry) / 1000,
    digits: acc.digits.append((a.nthOr(acc.index, 0) + b.nthOr(acc.index, 0) + acc.carry) % 1000)
  })
  if (result.carry > 0) result.digits.append(result.carry) else result.digits
pure def subtractAmounts(a: Amount, b: Amount): Amount =
  val result = a.foldl({ index: 0, borrow: 0, digits: List() }, (acc, ignored) => {
    index: acc.index + 1,
    borrow: if (a.nthOr(acc.index, 0) - b.nthOr(acc.index, 0) - acc.borrow < 0) 1 else 0,
    digits: acc.digits.append(if (a.nthOr(acc.index, 0) - b.nthOr(acc.index, 0) - acc.borrow < 0)
      a.nthOr(acc.index, 0) - b.nthOr(acc.index, 0) - acc.borrow + 1000
      else a.nthOr(acc.index, 0) - b.nthOr(acc.index, 0) - acc.borrow)
  })
  result.digits
pure def lawZeroIdentity(a: Amount): bool = validAmount(a) implies equalAmounts(addAmounts(a, zero), a)
```

### Carry and borrow preserve valid base-unit digits

A valid operand is a nonempty sequence of digits from zero to 999. Addition
returns a valid amount, including when the final carry adds a limb.
Subtraction produces valid digits. The caller still checks the minuend before
using a subtraction as a financial amount.

```quint
pure def lawAdditionValid(a: Amount, b: Amount): bool =
  (validAmount(a) and validAmount(b)) implies validAmount(addAmounts(a, b))
pure def lawSubtractionValid(a: Amount, b: Amount): bool =
  (validAmount(a) and validAmount(b)) implies validAmount(subtractAmounts(a, b))
```

### Addition is independent of operand order

Reordering the operands preserves the exact sum, including its limb sequence.

```quint
pure def lawAddCommutative(a: Amount, b: Amount): bool = addAmounts(a, b) == addAmounts(b, a)
```

### Addition is positive exactly when at least one summand is positive

All valid amounts are nonnegative. A positive share therefore makes the
recipient total positive, even across trailing zero limbs.

```quint
pure def lawPositiveAddition(a: Amount, b: Amount): bool =
  (validAmount(a) and validAmount(b)) implies
    (positiveAmount(addAmounts(a, b)) == (positiveAmount(a) or positiveAmount(b)))
```

### Compatible amounts obey exact order, addition and subtraction

Comparison gives the same order as the value of the digits, including zero
padding. Adding the same valid amount preserves order and equivalent values.
Subtraction reconstructs the original value once the subtrahend is added back.

```quint
pure def lawNumericOrderTotal(a: Amount, b: Amount): bool =
  (validAmount(a) and validAmount(b)) implies
    compareAmounts(a, b) >= -1 and compareAmounts(a, b) <= 1 and compareAmounts(a, b) == (0 - compareAmounts(b, a))
pure def lawNumericOrderTransitive(a: Amount, b: Amount, c: Amount): bool =
  (validAmount(a) and validAmount(b) and validAmount(c)) implies
    ((compareAmounts(a, b) <= 0 and compareAmounts(b, c) <= 0) implies compareAmounts(a, c) <= 0)
      and ((compareAmounts(a, b) < 0 and compareAmounts(b, c) <= 0) implies compareAmounts(a, c) < 0)
      and ((compareAmounts(a, b) <= 0 and compareAmounts(b, c) < 0) implies compareAmounts(a, c) < 0)
pure def lawAddOrder(a: Amount, b: Amount, c: Amount): bool =
  (validAmount(a) and validAmount(b) and validAmount(c)) implies
    compareAmounts(addAmounts(a, c), addAmounts(b, c)) == compareAmounts(a, b)
pure def lawUnitGap(a: Amount, b: Amount): bool =
  (validAmount(a) and validAmount(b) and compareAmounts(a, b) < 0) implies
    compareAmounts(addAmounts(a, List(1)), b) <= 0
pure def lawAddMonotone(a: Amount, b: Amount): bool =
  (validAmount(a) and validAmount(b)) implies compareAmounts(addAmounts(a, b), a) >= 0
pure def lawAddCongruence(a: Amount, b: Amount, c: Amount): bool =
  (validAmount(a) and validAmount(b) and validAmount(c) and equalAmounts(a, b)) implies
    equalAmounts(addAmounts(a, c), addAmounts(b, c)) and equalAmounts(addAmounts(c, a), addAmounts(c, b))
pure def lawAddAssociative(a: Amount, b: Amount, c: Amount): bool =
  (validAmount(a) and validAmount(b) and validAmount(c)) implies
    equalAmounts(addAmounts(addAmounts(a, b), c), addAmounts(a, addAmounts(b, c)))
pure def lawSubtractionReconstructs(a: Amount, b: Amount): bool =
  (validAmount(a) and validAmount(b) and compareAmounts(a, b) >= 0) implies
    equalAmounts(addAmounts(subtractAmounts(a, b), b), a)
pure def lawSubtractCongruence(a: Amount, b: Amount, c: Amount): bool =
  (validAmount(a) and validAmount(b) and validAmount(c) and equalAmounts(a, b)) implies
    ((compareAmounts(a, c) >= 0) implies equalAmounts(subtractAmounts(a, c), subtractAmounts(b, c)))
      and ((compareAmounts(c, a) >= 0) implies equalAmounts(subtractAmounts(c, a), subtractAmounts(c, b)))
pure def lawSubtractionAtMost(a: Amount, b: Amount): bool =
  (validAmount(a) and validAmount(b) and compareAmounts(a, b) >= 0) implies
    compareAmounts(subtractAmounts(a, b), a) <= 0
```

### Each fee rate is named once

Slop's fee on an ordinary award from a project pool, for a reward month
through December 2026, is named by
`ordinaryFeeDivisor`, 50: the ordinary fee divides the gross by it, rounded
up, so it is the smallest whole base unit at or above the gross times
`payoutFeeBasisPoints`, 10,000 basis points over the divisor, 200. A rate
whose divisor does not divide 10,000 exactly breaks
`lawOrdinaryFeeIsThePayoutRate`. The owner's withdrawal of unused free funds
through December 2026 is charged `withdrawalFeeBasisPoints`, a rate of its
own, also 200. Such a withdrawal computes the ordinary fee, so
`lawWithdrawalsChargeTheWithdrawalRate` holds only while the two rates are
equal: a change to one rate cannot decide the other. A monthly pool without a
vault records `unvaultedPoolFeeBasisPoints`, 100, and an external-prize share
`externalPrizeFeeBasisPoints`, 1,000. A private security programme created
after the change that applies the owner decision of 4 December 2026 charges
its sponsor `securityFeeOnTopBasisPoints`, 1,500, on top of each accepted
award; a programme created earlier, published or still a draft, keeps the
75/25 split, which deducts a quarter from the gross. The settlement kernels, the backend's
registry checks and the frontend's proposal, projections and fee previews
read these names and cite this rule. `historicalFeeDivisor`, 50, and its rate
`historicalFeeBasisPoints`, 200, are the terms that every award, withdrawal
and published payment recorded so far was charged and that the deployed
escrow contracts compute. The legacy floor fee and the October 2026 import
read them, never the payout rate, so a change to the payout rate does not
restate them. "The project pool fee follows the reward month" below names the
rate of a later month, and a published receipt reads the rate of its month.

```quint
pure val basisPointsScale = 10000
pure val ordinaryFeeDivisor = 50
pure val payoutFeeBasisPoints = basisPointsScale / ordinaryFeeDivisor
pure val withdrawalFeeBasisPoints = 200
pure val unvaultedPoolFeeBasisPoints = 100
pure val externalPrizeFeeBasisPoints = 1000
pure val securityFeeOnTopBasisPoints = 1500
pure val historicalFeeDivisor = 50
pure val historicalFeeBasisPoints = basisPointsScale / historicalFeeDivisor
pure def lawOrdinaryFeeIsThePayoutRate(scalarGross: int): bool = scalarGross > 0 implies
  (ordinaryFee(scalarGross) - 1) * basisPointsScale < scalarGross * payoutFeeBasisPoints
    and scalarGross * payoutFeeBasisPoints <= ordinaryFee(scalarGross) * basisPointsScale
pure def lawWithdrawalsChargeTheWithdrawalRate(scalarGross: int): bool = scalarGross > 0 implies
  (ordinaryFee(scalarGross) - 1) * basisPointsScale < scalarGross * withdrawalFeeBasisPoints
    and scalarGross * withdrawalFeeBasisPoints <= ordinaryFee(scalarGross) * basisPointsScale
```

### Ordinary fees round upward and private splits require exact division

Scalar compatibility helpers retain existing safe-integer callers. Full-width fee and allocation operations below use limb arithmetic. A one-unit ordinary award has zero net. A private 75/25 award requires exact quarter division and never adds the ordinary fee.

```quint
pure def ordinaryFee(scalarGross: int): int = if (scalarGross <= 0) 0 else scalarGross / ordinaryFeeDivisor + (if (scalarGross % ordinaryFeeDivisor == 0) 0 else 1)
pure def ordinaryNet(scalarGross: int): int = scalarGross - ordinaryFee(scalarGross)
pure def privateResearcher(scalarGross: int): int = if (scalarGross >= 0 and scalarGross % 4 == 0) scalarGross / 4 * 3 else 0
pure def privateSponsor(scalarGross: int): int = if (scalarGross >= 0 and scalarGross % 4 == 0) scalarGross / 4 else 0
pure def lawOrdinaryConservation(scalarGross: int): bool = scalarGross >= 0 implies ordinaryNet(scalarGross) + ordinaryFee(scalarGross) == scalarGross
pure def lawPrivateConservation(scalarGross: int): bool = (scalarGross >= 0 and scalarGross % 4 == 0) implies privateResearcher(scalarGross) + privateSponsor(scalarGross) == scalarGross
```

### A security fee charged on top rounds up and leaves the whole award to the researcher

Under the fee-on-top mode the sponsor's vault reserves the accepted award
plus `securityFeeOnTop` of it: the smallest whole base unit at or above the
award times `securityFeeOnTopBasisPoints`, so the fee rounds up in Slop's
favour as the ordinary fee does, and no award can avoid it by being small.
The researcher's principal is the whole award and the fee is paid to the
network fee wallet. Reserved gross minus the fee is exactly the award, so a
payment of principal and fee spends exactly what was reserved. A recorded
gross and fee form a `sponsoredSplit` when the fee is the fee on top of what
is left after it, and that is a positive award. Because `sponsoredReservedAmount`
is strictly increasing on positive awards and `basisPointsScale` is smaller than
`basisPointsScale + securityFeeOnTopBasisPoints`, integer division of
`gross * basisPointsScale` by `basisPointsScale + securityFeeOnTopBasisPoints`
recovers the exact award `sponsoredPrincipalAmount(gross)` whenever `gross` is
a reachable sponsored reservation (`sponsoredSplitPossible(gross)`).

```quint
pure def securityFeeOnTop(scalarAward: int): int =
  if (scalarAward <= 0) 0 else (scalarAward * securityFeeOnTopBasisPoints + basisPointsScale - 1) / basisPointsScale
pure def sponsoredReserved(scalarAward: int): int = scalarAward + securityFeeOnTop(scalarAward)
pure def lawSecurityFeeOnTopIsTheRate(scalarAward: int): bool = scalarAward > 0 implies
  (securityFeeOnTop(scalarAward) - 1) * basisPointsScale < scalarAward * securityFeeOnTopBasisPoints
    and scalarAward * securityFeeOnTopBasisPoints <= securityFeeOnTop(scalarAward) * basisPointsScale
pure def lawSecurityFeeOnTopWithinAward(scalarAward: int): bool = scalarAward > 0 implies
  securityFeeOnTop(scalarAward) >= 1 and securityFeeOnTop(scalarAward) <= scalarAward
    and sponsoredReserved(scalarAward) - securityFeeOnTop(scalarAward) == scalarAward
pure def securityFeeOnTopAmount(award: Amount): Amount =
  val divided = divideAmounts(multiplyAmounts(award, smallAmount(securityFeeOnTopBasisPoints)), smallAmount(basisPointsScale))
  if (positiveAmount(divided.remainder)) addAmounts(divided.quotient, List(1)) else divided.quotient
pure def sponsoredReservedAmount(award: Amount): Amount = addAmounts(award, securityFeeOnTopAmount(award))
pure def lawFullSecurityFeeOnTopRoundsUp(a: Amount): bool =
  val owed = multiplyAmounts(a, smallAmount(securityFeeOnTopBasisPoints))
  val charged = multiplyAmounts(securityFeeOnTopAmount(a), smallAmount(basisPointsScale))
  validAmount(a) implies compareAmounts(owed, charged) <= 0
    and compareAmounts(charged, addAmounts(owed, smallAmount(basisPointsScale))) < 0
pure def lawFullSponsoredConservation(a: Amount): bool = validAmount(a) implies
  validAmount(securityFeeOnTopAmount(a)) and validAmount(sponsoredReservedAmount(a))
    and equalAmounts(subtractAmounts(sponsoredReservedAmount(a), securityFeeOnTopAmount(a)), a)
pure def sponsoredSplit(gross: Amount, fee: Amount): bool =
  validAmount(gross) and validAmount(fee) and compareAmounts(gross, fee) > 0
    and equalAmounts(fee, securityFeeOnTopAmount(subtractAmounts(gross, fee)))
pure def lawSponsoredSplitHolds(a: Amount): bool = (validAmount(a) and positiveAmount(a)) implies
  sponsoredSplit(sponsoredReservedAmount(a), securityFeeOnTopAmount(a))
pure def sponsoredPrincipalAmount(gross: Amount): Amount =
  divideAmounts(multiplyAmounts(gross, smallAmount(basisPointsScale)),
    smallAmount(basisPointsScale + securityFeeOnTopBasisPoints)).quotient
pure def sponsoredFeeFromGross(gross: Amount): Amount = securityFeeOnTopAmount(sponsoredPrincipalAmount(gross))
pure def sponsoredSplitPossible(gross: Amount): bool =
  validAmount(gross) and positiveAmount(sponsoredPrincipalAmount(gross))
    and equalAmounts(sponsoredReservedAmount(sponsoredPrincipalAmount(gross)), gross)
pure def lawSponsoredPrincipalInverse(a: Amount): bool = (validAmount(a) and positiveAmount(a)) implies
  equalAmounts(sponsoredPrincipalAmount(sponsoredReservedAmount(a)), a)
    and sponsoredSplitPossible(sponsoredReservedAmount(a))
pure def lawFullSponsoredGrossConservation(gross: Amount): bool = sponsoredSplitPossible(gross) implies
  validAmount(sponsoredPrincipalAmount(gross)) and validAmount(sponsoredFeeFromGross(gross))
    and equalAmounts(addAmounts(sponsoredPrincipalAmount(gross), sponsoredFeeFromGross(gross)), gross)
    and sponsoredSplit(gross, sponsoredFeeFromGross(gross))
```

### Contract amounts stay inside the unsigned integer range of their network

EVM escrow counters and amounts are `uint128`; Solana program amounts are
`u64`. D1 stores the same base units. An amount above the network maximum
cannot be represented on chain and is refused before any obligation, cap,
allocation or deposit uses it.

```quint
pure val maxU64: Amount = List(615, 551, 709, 73, 744, 446, 18)
pure val maxU128: Amount = List(455, 211, 768, 431, 607, 374, 463, 463, 938, 920, 366, 282, 340)
pure def withinMaximum(a: Amount, maximum: Amount): bool = validAmount(a) and compareAmounts(a, maximum) <= 0
pure def lawRangeIsValid(a: Amount, maximum: Amount): bool = withinMaximum(a, maximum) implies validAmount(a)
```

## Story: Admit the exact supported token behavior

### Token-2022 admission permits only immutable metadata and immutable token ownership

A Token-2022 mint is admitted only when its account is between 1 and 1,024 bytes, it has no mint authority and no freeze authority, so its supply is fixed and no holder can be frozen, its metadata pointer and metadata have no update authority and name the mint itself, each of its mint extensions is MetadataPointer or TokenMetadata, and each extension on its token account is ImmutableOwner. Native ETH and SOL use their native asset path. Classic tokens retain their verified mint and token-program identity. Stablecoin approval is registry policy and is never inferred from a ticker. Every token must keep the same verified decimals throughout its obligation history.

```quint
type AssetKind = Native | Classic | Token2022
pure def token2022Admissible(mintBytes: int, mintAuthority: bool, freezeAuthority: bool,
  pointerAuthority: bool, updateAuthority: bool, selfHosted: bool,
  mintExtensions: List[str], accountExtensions: List[str]): bool =
  mintBytes > 0 and mintBytes <= 1024 and not(mintAuthority) and not(freezeAuthority)
    and not(pointerAuthority) and not(updateAuthority) and selfHosted
    and mintExtensions.every(x => x == "MetadataPointer" or x == "TokenMetadata")
    and accountExtensions.every(x => x == "ImmutableOwner")
pure def sameAsset(network: str, asset: str, program: str, decimals: int,
  expectedNetwork: str, expectedAsset: str, expectedProgram: str, expectedDecimals: int): bool =
  network == expectedNetwork and asset == expectedAsset and program == expectedProgram
    and decimals == expectedDecimals and decimals >= 0
```


## Story: Multiply and divide full-width monetary values

### Multiplication accumulates shifted limb products without converting the amount to a number

Every multiplier limb is below 1000. A per-limb product plus carry stays below one million. The six extraction steps in smallAmount cover every nonnegative JavaScript safe integer, including collection ranks, and impose no bound on Amount length.

```quint
pure def multiplySmall(a: Amount, factor: int): Amount =
  val scaled = a.foldl({ carry: 0, digits: List() }, (acc, digit) => {
    carry: (digit * factor + acc.carry) / 1000,
    digits: acc.digits.append((digit * factor + acc.carry) % 1000)
  })
  if (scaled.carry > 0) scaled.digits.append(scaled.carry) else scaled.digits
pure def multiplyAmounts(a: Amount, b: Amount): Amount =
  val multiplied = b.foldl({ prefix: List(), product: zero }, (acc, digit) => {
    prefix: acc.prefix.append(0),
    product: addAmounts(acc.product, acc.prefix.concat(multiplySmall(a, digit)))
  })
  multiplied.product
pure def reverseAmount(a: Amount): Amount = a.foldl(List(), (acc, digit) => List(digit).concat(acc))
pure def lawMultiplyOne(a: Amount): bool = validAmount(a) implies equalAmounts(multiplyAmounts(a, List(1)), a)
```

### Full-width products preserve value, distributivity, and exact cancellation

Equivalent limb vectors produce equivalent products. Multiplication by a
positive valid amount is injective over valid amounts and distributes over
addition. Division by one preserves the dividend and leaves zero remainder.

```quint
pure def lawMultiplyCongruence(a: Amount, b: Amount, c: Amount): bool =
  (validAmount(a) and validAmount(b) and validAmount(c) and equalAmounts(a, b)) implies
    equalAmounts(multiplyAmounts(a, c), multiplyAmounts(b, c)) and equalAmounts(multiplyAmounts(c, a), multiplyAmounts(c, b))
pure def lawMultiplyCommutative(a: Amount, b: Amount): bool =
  (validAmount(a) and validAmount(b)) implies equalAmounts(multiplyAmounts(a, b), multiplyAmounts(b, a))
pure def lawMultiplyAddition(a: Amount, b: Amount, c: Amount): bool =
  (validAmount(a) and validAmount(b) and validAmount(c)) implies
    equalAmounts(multiplyAmounts(a, addAmounts(b, c)), addAmounts(multiplyAmounts(a, b), multiplyAmounts(a, c)))
pure def lawMultiplyCancellation(a: Amount, b: Amount, c: Amount): bool =
  (validAmount(a) and validAmount(b) and validAmount(c) and positiveAmount(c)) implies
    compareAmounts(multiplyAmounts(a, c), multiplyAmounts(b, c)) == compareAmounts(a, b)
pure def lawMultiplyZero(a: Amount): bool = validAmount(a) implies
  equalAmounts(multiplyAmounts(a, zero), zero) and equalAmounts(multiplyAmounts(zero, a), zero)
pure def lawDivisionByOne(a: Amount): bool = validAmount(a) implies
  equalAmounts(divideAmounts(a, List(1)).quotient, a) and equalAmounts(divideAmounts(a, List(1)).remainder, zero)
```

### Long division chooses each quotient limb by ten fixed binary decisions

The dividend is processed from its most significant limb. The prior remainder is below the divisor, so bringing down one base-1000 limb yields a quotient digit below 1000. The bit decisions select the largest digit whose product fits. Division by zero returns the input as remainder and a zero quotient, and financial callers require a positive divisor.

```quint
pure val quotientBits = List(512, 256, 128, 64, 32, 16, 8, 4, 2, 1)
pure def quotientCandidate(digit: int, bit: int, partial: Amount, divisor: Amount): int =
  if (digit + bit < 1000 and compareAmounts(multiplySmall(divisor, digit + bit), partial) <= 0) digit + bit else digit
pure def quotientDigit(partial: Amount, divisor: Amount): int =
  quotientBits.foldl(0, (digit, bit) => quotientCandidate(digit, bit, partial, divisor))
pure def divisionStep(acc: Division, nextDigit: int, divisor: Amount): Division =
  val broughtDown = List(nextDigit).concat(acc.remainder)
  val selected = quotientDigit(broughtDown, divisor)
  { quotient: acc.quotient.append(selected),
    remainder: subtractAmounts(broughtDown, multiplySmall(divisor, selected)) }
pure def divideAmounts(dividend: Amount, divisor: Amount): Division =
  val divided = reverseAmount(dividend).foldl({ quotient: List(), remainder: zero },
    (acc, digit) => divisionStep(acc, digit, divisor))
  if (not(positiveAmount(divisor))) { quotient: zero, remainder: dividend }
  else { quotient: reverseAmount(divided.quotient), remainder: divided.remainder }
pure val aValues = Set(List(0), List(1), List(999), List(0, 1), List(999, 1))
pure val bValues = Set(List(1), List(2), List(50), List(999), List(0, 1))
pure def lawDivisionReconstructs(a: Amount, b: Amount): bool =
  val divided = divideAmounts(a, b)
  (validAmount(a) and validAmount(b) and positiveAmount(b)) implies
    equalAmounts(addAmounts(multiplyAmounts(divided.quotient, b), divided.remainder), a)
pure def lawDivisionRemainder(a: Amount, b: Amount): bool =
  (validAmount(a) and validAmount(b) and positiveAmount(b)) implies
    compareAmounts(divideAmounts(a, b).remainder, b) < 0
```

### Full-width ordinary and private fee calculations conserve every base unit

```quint
pure def ordinaryFeeAmount(gross: Amount): Amount =
  val divided = divideAmounts(gross, List(ordinaryFeeDivisor))
  if (positiveAmount(divided.remainder)) addAmounts(divided.quotient, List(1)) else divided.quotient
pure def ordinaryNetAmount(gross: Amount): Amount = subtractAmounts(gross, ordinaryFeeAmount(gross))
pure def privateSplitPossible(gross: Amount): bool = validAmount(gross) and equalAmounts(divideAmounts(gross, List(4)).remainder, zero)
pure def privateFeeAmount(gross: Amount): Amount = divideAmounts(gross, List(4)).quotient
pure def privateResearcherAmount(gross: Amount): Amount = multiplySmall(privateFeeAmount(gross), 3)
pure def lawFullOrdinaryConservation(a: Amount): bool = validAmount(a) implies
  equalAmounts(addAmounts(ordinaryFeeAmount(a), ordinaryNetAmount(a)), a)
pure def lawFullPrivateConservation(a: Amount): bool = privateSplitPossible(a) implies
  equalAmounts(addAmounts(privateFeeAmount(a), privateResearcherAmount(a)), a)
```

### The project pool fee follows the reward month: 2% through December 2026 and 10% from January 2027

Operator decision, 14 December 2026 (confirming the rule first recorded as an
owner decision of 6 December 2026): every project pool pays Slop 10% from
reward month 2027-01, an award already committed and a payout already stored
keep their fee, and the withdrawal fee follows. `poolFeeRaisedFrom`, 202701,
is the first month at the new rate. The fee of an award is
`poolFeeAmount` of the reward month that earned it, never of the day it is
committed, read or paid, so a month of 2026 pays 2% however late it settles.
A withdrawal of free funds from a project pool's vault has no reward month; it
pays the fee of the UTC month of the block that executes it. The vault contracts
charge these fees themselves: a monthly award the fee of its allocation's
period, and an owner's hand award, like a withdrawal, the fee of the UTC month
of its block, so awarding free funds to oneself never costs less than
withdrawing them. A reader therefore accepts either rate for an award that no
monthly allocation records, and holds a monthly award to its period's rate. A
finalized withdrawal of 2027 that a vault not yet upgraded charged at 2% is
still the owner's own withdrawal and is accepted. Both fees round up to a whole base unit, and
neither exceeds the gross. A private bounty vault, a prize vault and an
external-prize share keep their own rates. The fee terms that a registered
manifest records state the rate at registration; they do not set the rate of
a later month.

```quint
pure val poolFeeRaisedFrom = 202701
pure val raisedFeeDivisor = 10
pure def poolFeeDivisor(month: int): int = if (month >= poolFeeRaisedFrom) raisedFeeDivisor else ordinaryFeeDivisor
pure def poolFeeBasisPoints(month: int): int = basisPointsScale / poolFeeDivisor(month)
pure def raisedFeeAmount(gross: Amount): Amount =
  val divided = divideAmounts(gross, List(raisedFeeDivisor))
  if (positiveAmount(divided.remainder)) addAmounts(divided.quotient, List(1)) else divided.quotient
pure def poolFeeAmount(month: int, gross: Amount): Amount =
  if (month >= poolFeeRaisedFrom) raisedFeeAmount(gross) else ordinaryFeeAmount(gross)
pure def poolNetAmount(month: int, gross: Amount): Amount = subtractAmounts(gross, poolFeeAmount(month, gross))
pure def lawPoolFeeRate(month: int): bool = poolFeeBasisPoints(month) * poolFeeDivisor(month) == basisPointsScale
  and poolFeeBasisPoints(month) == (if (month < poolFeeRaisedFrom) payoutFeeBasisPoints else 1000)
pure def lawEarlierMonthsKeepTheOrdinaryFee(month: int, a: Amount): bool = month < poolFeeRaisedFrom implies
  poolFeeAmount(month, a) == ordinaryFeeAmount(a) and poolNetAmount(month, a) == ordinaryNetAmount(a)
pure def lawLaterMonthsPayTheRaisedFee(month: int, a: Amount): bool = month >= poolFeeRaisedFrom implies
  poolFeeAmount(month, a) == raisedFeeAmount(a) and poolNetAmount(month, a) == subtractAmounts(a, raisedFeeAmount(a))
pure def lawPoolAmountsValid(month: int, a: Amount): bool =
  validAmount(a) implies validAmount(poolFeeAmount(month, a)) and validAmount(poolNetAmount(month, a))
pure def lawPoolConservation(month: int, a: Amount): bool = validAmount(a) implies
  equalAmounts(addAmounts(poolFeeAmount(month, a), poolNetAmount(month, a)), a)
pure def lawRaisedFeeRoundsUp(a: Amount): bool =
  val charged = multiplyAmounts(raisedFeeAmount(a), List(raisedFeeDivisor))
  validAmount(a) implies compareAmounts(a, charged) <= 0
    and compareAmounts(charged, addAmounts(a, List(raisedFeeDivisor))) < 0
```

### The legacy floor fee is exactly one base unit below the ordinary fee when 50 does not divide the gross, and equal to it otherwise

New fee computation always rounds up: every new obligation, withdrawal,
frozen monthly award and attestation snapshot uses `poolFeeAmount`.
A vault deployed before fees rounded up holds awards and withdrawals whose
fee is `floor(gross / 50)`; the deployed contract keeps them
([EVM escrow](../contracts/evmEscrow.md)), and historical v1 records retain
their original fee (Slop AGENTS). The old application accepted finalized
evidence of such a legacy ordinary award, withdrawal or frozen v1 monthly
snapshot when its fee was either the rounded-up fee or the floor fee
(development `src/lib/verified-money.ts` `ordinaryFeeMatches`,
`freezeMonthlyAmounts(rows, legacyFloorFee)`,
`backend/payments/monthly-attestation.ts` and `contracts/evm/adapter.ts`).
The floor fee divides by `historicalFeeDivisor`, which a change to the payout
rate does not move, and `lawLegacyFloorOneBelow` compares it with the current
ordinary fee, so it holds only while the payout rate is the historical rate.
`ordinaryFeeEvidenceMatches` states that acceptance for a caller that knows
the award's fee terms. [Payment evidence](./payment.md) does not use it yet:
it still requires the configured rounded-up fee, so legacy floor-fee
evidence is held for investigation. Whether payment configuration carries
the award's fee terms and accepts the floor fee is an owner decision still
pending.

```quint
pure def legacyFloorFeeAmount(gross: Amount): Amount = divideAmounts(gross, List(historicalFeeDivisor)).quotient
pure def ordinaryFeeEvidenceMatches(gross: Amount, fee: Amount, legacyTerms: bool): bool =
  validAmount(gross) and validAmount(fee) and
    (equalAmounts(fee, ordinaryFeeAmount(gross)) or (legacyTerms and equalAmounts(fee, legacyFloorFeeAmount(gross))))
pure def lawLegacyFloorOneBelow(a: Amount): bool = validAmount(a) implies
  equalAmounts(ordinaryFeeAmount(a), if (positiveAmount(divideAmounts(a, List(historicalFeeDivisor)).remainder))
    addAmounts(legacyFloorFeeAmount(a), List(1)) else legacyFloorFeeAmount(a))
```

### Multiplication, division and derived fees preserve valid limb representations

Products, quotient, remainder and fees retain nonempty base-1000 limbs.
A single-limb multiplication factor must be between zero and 999.

```quint
pure def lawMultiplySmallValid(a: Amount, factor: int): bool =
  (validAmount(a) and factor >= 0 and factor < 1000) implies validAmount(multiplySmall(a, factor))
pure def lawMultiplyValid(a: Amount, b: Amount): bool =
  (validAmount(a) and validAmount(b)) implies validAmount(multiplyAmounts(a, b))
pure def lawDivisionValid(a: Amount, b: Amount): bool =
  val divided = divideAmounts(a, b)
  (validAmount(a) and validAmount(b)) implies validAmount(divided.quotient) and validAmount(divided.remainder)
pure def lawOrdinaryAmountsValid(a: Amount): bool =
  validAmount(a) implies validAmount(ordinaryFeeAmount(a)) and validAmount(ordinaryNetAmount(a))
pure def lawPrivateAmountsValid(a: Amount): bool =
  validAmount(a) implies validAmount(privateFeeAmount(a)) and validAmount(privateResearcherAmount(a))
```

### Simulation samples exercise missing, matching and conflicting evidence

These input sets bound simulation only. Routine random exploration uses at
most two limbs so arithmetic does not dominate state coverage. Independent
BigInt differential cases and guided journeys cover values through 2^256 - 1.
General proofs quantify over arbitrary-length amounts. The generated guards
accept every value allowed by their declared types and product rules.

```quint
pure val assetValues = Set("", "a", "b")
pure val decimalsValues = Set(0, 1, 2)
pure val expectedAssetValues = Set("", "a", "b")
pure val expectedDecimalsValues = Set(0, 1, 2)
pure val expectedNetworkValues = Set("", "a", "b")
pure val expectedProgramValues = Set("", "a", "b")
pure val factorValues = Set(0, 1, 2)
pure val scalarGrossValues = Set(0, 1, 2, 49, 50, 51)
pure val scalarAwardValues = Set(0, 1, 6, 7, 100, 10000)
pure val grossValues = Set(List(0), List(1), List(2), List(4), List(50), List(115), List(0, 1))
pure val mintBytesValues = Set(0, 1, 2)
pure val monthValues = Set(0, 202612, 202701, 202801)
pure val nValues = Set(0, 1, 2)
pure val networkValues = Set("", "a", "b")
pure val programValues = Set("", "a", "b")
```
