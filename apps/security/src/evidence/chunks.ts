//@ backend dafny
// spec/security/evidence.md, "References, permanent admission and pending uploads are separate"

/** @throws {never} */
//@ pure
export function partCount(size: bigint, width: bigint): bigint {
  //@ ensures size > 0 && width > 0 ==> \result > 0 && (\result - 1) * width < size && size <= \result * width
  //@ ensures size <= 0 || width <= 0 ==> \result === 0
  if (size <= 0n || width <= 0n) return 0n;
  return (size - 1n) / width + 1n;
}

/** @throws {never} */
//@ pure
export function partSize(size: bigint, width: bigint, index: bigint): bigint {
  //@ ensures size > 0 && width > 0 && index >= 0 && index < partCount(size, width) ==> \result > 0 && \result <= width && index * width + \result <= size
  //@ ensures size > 0 && width > 0 && index >= 0 && index < partCount(size, width) - 1 ==> \result === width
  //@ ensures size > 0 && width > 0 && index === partCount(size, width) - 1 ==> index * width + \result === size
  //@ ensures size <= 0 || width <= 0 || index < 0 || index >= partCount(size, width) ==> \result === 0
  if (size <= 0n || width <= 0n || index < 0n || index >= partCount(size, width)) return 0n;
  const remaining = size - index * width;
  return remaining < width ? remaining : width;
}

/** @throws {never} */
//@ pure
export function chunked(size: bigint, width: bigint): boolean {
  //@ ensures \result <==> width > 0 && size > width
  //@ ensures \result ==> partCount(size, width) > 1
  return width > 0n && size > width;
}

/** @throws {never} */
//@ pure
export function slotAccepted(index: bigint, size: bigint, width: bigint): boolean {
  //@ ensures \result <==> width > 0 && index >= -1 && size >= 0 && size <= width
  return width > 0n && index >= -1n && size >= 0n && size <= width;
}
