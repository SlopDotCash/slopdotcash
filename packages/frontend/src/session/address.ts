// spec/frontend/emailAction.md, "An email verify or unsubscribe token survives sign-in and is applied once to the signed-in account"; spec/backend/local.md, "A handoff binds one actor, exact loopback origin and environment"

export interface Address {
  readonly pathname: string;
  readonly search: string;
  readonly hash: string;
}

const recordedPath = (path: string) => {
  const recorded = path.trim();
  return recorded === "" ? "/" : recorded;
};

/** @throws {never} */
export function currentAddress(): Address {
  if (typeof location === "undefined") return { pathname: "/", search: "", hash: "" };
  return { pathname: recordedPath(location.pathname), search: location.search.trim(), hash: location.hash.trim() };
}

/** @throws {never} */
export function replaceAddress(path: string, keepState: boolean): void {
  if (typeof history === "undefined") return;
  try {
    history.replaceState(keepState ? history.state : null, "", recordedPath(path));
  } catch {
    return;
  }
}

/** @throws {never} */
export function leaveFor(path: string): void {
  if (typeof location === "undefined") return;
  location.assign(recordedPath(path));
}
