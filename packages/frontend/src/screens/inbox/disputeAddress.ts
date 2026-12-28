// spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"

/** @throws {never} */
export function disputeAddress(
  startedPathname: string,
  current: { readonly pathname: string; readonly search: string; readonly hash: string },
  id: string,
): string | undefined {
  if (current.pathname !== startedPathname) return undefined;
  const query = new URLSearchParams(current.search);
  query.delete("points");
  query.set("pointsDispute", id);
  return `${current.pathname}?${query}${current.hash}`;
}
