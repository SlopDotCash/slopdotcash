//@ backend dafny
// spec/frontend/composition.md, "A focus identity refresh changes the account only through sign-in or sign-out"

export type SessionStatus = "checking" | "signedOut" | "failed" | "signedIn";

function recordedStatus(status: string): string {
  return status.trim().toLowerCase();
}

//@ pure
export function keepsShownSession(shown: SessionStatus, next: SessionStatus): boolean {
  //@ ensures (shown !== "checking" && next === "checking") ==> \result
  //@ ensures (shown === "signedIn" && next === "failed") ==> \result
  //@ ensures (shown === "checking" || next === "signedIn" || next === "signedOut") ==> !\result
  //@ ensures (next === "failed" && shown !== "signedIn") ==> !\result
  const shownStatus = recordedStatus(shown);
  const nextStatus = recordedStatus(next);
  return shownStatus !== "checking" && (nextStatus === "checking" || (nextStatus === "failed" && shownStatus === "signedin"));
}
