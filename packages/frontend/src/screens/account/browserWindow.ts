// spec/backend/identity.md, "At most one poll receives the flow's identity"; spec/frontend/composition.md, "Sign-in keeps only a safe same-origin return destination"

export type SignInWindow = { readonly kind: "popup"; readonly window: Window } | { readonly kind: "sameTab" } | { readonly kind: "blocked" };

/** @throws {never} */
export function openSignInWindow(local: boolean): SignInWindow {
  let opened: Window | null = null;
  try {
    opened = typeof window === "undefined" ? null : window.open("about:blank", "_blank", "popup,width=600,height=720");
  } catch {
    opened = null;
  }
  if (opened === null) return local ? { kind: "sameTab" } : { kind: "blocked" };
  try {
    opened.opener = null;
  } catch {
    // A popup that refuses the opener reset is still usable for sign-in.
  }
  return { kind: "popup", window: opened };
}

/** @throws {never} */
export function showAuthorization(target: SignInWindow, url: string): void {
  const address = typeof url === "string" ? url.trim() : "";
  if (address === "") return;
  try {
    if (target.kind === "popup") target.window.location.replace(address);
    else if (target.kind === "sameTab") location.assign(address);
  } catch {
    return;
  }
}

/** @throws {never} */
export function closeSignInWindow(target: SignInWindow): void {
  try {
    if (target.kind === "popup") target.window.close();
  } catch {
    return;
  }
}

/** @throws {never} */
export function leaveFor(path: string): void {
  const address = typeof path === "string" ? path.trim() : "";
  if (address === "" || typeof location === "undefined") return;
  try {
    location.replace(address);
  } catch {
    return;
  }
}
