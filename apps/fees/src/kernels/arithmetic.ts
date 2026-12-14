//@ backend dafny
// spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"; spec/fees/conversion.md, "Native gas is reserved before signing and committed atomically with the signed row"

//@ pure
export function roundedDivision(numerator: bigint, denominator: bigint, up: boolean): bigint {
  //@ ensures \result >= 0
  //@ ensures numerator < 0 || denominator <= 0 ==> \result === 0
  //@ ensures numerator >= 0 && denominator > 0 && !up ==> \result * denominator <= numerator && numerator < (\result + 1) * denominator
  //@ ensures numerator >= 0 && denominator > 0 && up ==> (\result - 1) * denominator < numerator && numerator <= \result * denominator
  if (numerator < 0n || denominator <= 0n) return 0n;
  return up ? (numerator + denominator - 1n) / denominator : numerator / denominator;
}

//@ pure
export function minimumOutput(amountOut: bigint, slippageBps: bigint): bigint {
  //@ ensures amountOut >= 0 ==> 0 <= \result && \result <= amountOut
  //@ ensures amountOut < 0 || slippageBps >= 10000 ==> \result === 0
  //@ ensures amountOut >= 0 && slippageBps >= 0 && slippageBps <= 10000 ==> \result * 10000 <= amountOut * (10000 - slippageBps) && amountOut * (10000 - slippageBps) < (\result + 1) * 10000
  if (amountOut <= 0n || slippageBps >= 10000n) return 0n;
  const bps = slippageBps < 0n ? 0n : slippageBps;
  return (amountOut * (10000n - bps)) / 10000n;
}

//@ pure
export function remainingBudget(runCap: bigint, runUsed: bigint, dayCap: bigint, dayUsed: bigint): bigint {
  //@ ensures \result <= runCap - runUsed && \result <= dayCap - dayUsed
  //@ ensures \result == runCap - runUsed || \result == dayCap - dayUsed
  const run = runCap - runUsed;
  const day = dayCap - dayUsed;
  return run < day ? run : day;
}

//@ pure
export function rescaleInput(amount: bigint, remaining: bigint, quotedOut: bigint): bigint {
  //@ ensures amount > 0 ==> 0 <= \result && \result < amount
  //@ ensures amount <= 0 || remaining <= 0 || quotedOut <= remaining ==> \result === 0
  //@ ensures amount > 0 && remaining > 0 && quotedOut > remaining ==> \result * quotedOut * 100 <= amount * remaining * 98 && amount * remaining * 98 < (\result + 1) * quotedOut * 100
  if (amount <= 0n || remaining <= 0n || quotedOut <= remaining) return 0n;
  return (amount * remaining * 98n) / (quotedOut * 100n);
}

//@ pure
export function spendableNative(balance: bigint, reserve: bigint): bigint {
  //@ requires balance >= 0 && reserve >= 0
  //@ ensures 0 <= \result && \result <= balance
  //@ ensures balance <= reserve ==> \result == 0
  //@ ensures balance > reserve ==> \result + reserve == balance
  return balance > reserve ? balance - reserve : 0n;
}

//@ pure
export function rentIncrease(before: bigint, after: bigint): bigint {
  //@ requires before >= 0 && after >= 0
  //@ ensures \result >= 0
  //@ ensures after <= before ==> \result == 0
  //@ ensures after > before ==> \result == after - before
  return after > before ? after - before : 0n;
}

//@ pure
export function greaterAmount(left: bigint, right: bigint): bigint {
  //@ ensures \result >= left && \result >= right
  //@ ensures \result == left || \result == right
  return left > right ? left : right;
}

//@ pure
export function priceImpactCeiling(inputValue: bigint, outputValue: bigint): bigint {
  //@ ensures 0 <= \result && \result <= 10000
  //@ ensures inputValue <= 0 || outputValue >= inputValue ==> \result == 0
  //@ ensures inputValue > 0 && outputValue >= 0 && outputValue < inputValue ==> (\result - 1) * inputValue < (inputValue - outputValue) * 10000 && (inputValue - outputValue) * 10000 <= \result * inputValue
  if (inputValue <= 0n || outputValue >= inputValue) return 0n;
  if (outputValue <= 0n) return 10000n;
  return ((inputValue - outputValue) * 10000n + inputValue - 1n) / inputValue;
}

//@ pure
export function solanaNativeFee(fee: bigint, rent: bigint, before: bigint, after: bigint, principal: bigint): bigint {
  //@ requires fee >= 0 && rent >= 0 && before >= 0 && after >= 0 && principal >= 0
  //@ ensures \result >= fee + rent && \result >= before - after - principal
  //@ ensures \result == fee + rent || \result == before - after - principal
  //@ ensures before - after - principal <= fee + rent ==> \result == fee + rent
  return greaterAmount(fee + rent, before - after - principal);
}
