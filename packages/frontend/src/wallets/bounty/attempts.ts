//@ backend dafny
// spec/frontend/directBountyPrompt.md, "Storage keeps the other leg and never grants settlement authority"; spec/frontend/walletAttempt.md, "Recovery and settlement use the saved record of the signed-in account only"
import type { Attempt } from "../../../gen/frontend__walletAttempt.ts";

export interface SavedAttempt {
  readonly identity: string;
  readonly hash: string;
  readonly candidate: string;
}

//@ pure
export function directAttempt(saved: SavedAttempt, bytesId: string, fallback: string): Attempt {
  //@ requires fallback !== ""
  //@ ensures \result.bytesId === bytesId && \result.hash === saved.hash
  //@ ensures saved.identity !== "" ==> \result.identity === saved.identity && \result.candidate === saved.candidate
  //@ ensures saved.identity === "" && saved.candidate !== "" ==> \result.identity === "" && \result.candidate === saved.candidate
  //@ ensures saved.identity === "" && saved.candidate === "" && saved.hash !== "" ==> \result.identity === "" && \result.candidate === saved.hash
  //@ ensures saved.identity === "" && saved.candidate === "" && saved.hash === "" ==> \result.identity === fallback && \result.candidate === ""
  const identity = typeof saved.identity === "string" ? saved.identity.trim() : "";
  const hash = typeof saved.hash === "string" ? saved.hash.trim() : saved.hash;
  const candidate = typeof saved.candidate === "string" ? saved.candidate.trim() : saved.candidate;
  if (identity !== "") return { identity, bytesId, hash, candidate };
  const found = candidate !== "" ? candidate : hash;
  return { identity: found !== "" ? "" : fallback, bytesId, hash, candidate: found };
}

//@ pure
export function solanaAttempt(saved: SavedAttempt, bytesId: string, fallback: string): Attempt {
  //@ requires fallback !== ""
  //@ ensures \result.bytesId === bytesId && \result.hash === saved.hash && \result.candidate === saved.candidate
  //@ ensures saved.identity !== "" ==> \result.identity === saved.identity
  //@ ensures saved.identity === "" ==> \result.identity === fallback
  const identity = typeof saved.identity === "string" ? saved.identity.trim() : "";
  const hash = typeof saved.hash === "string" ? saved.hash.trim() : saved.hash;
  const candidate = typeof saved.candidate === "string" ? saved.candidate.trim() : saved.candidate;
  return { identity: identity !== "" ? identity : fallback, bytesId, hash, candidate };
}

//@ pure
export function savedOf(attempt: Attempt, fallback: string): SavedAttempt {
  //@ requires fallback !== ""
  //@ ensures \result.hash === attempt.hash && \result.candidate === attempt.candidate
  //@ ensures attempt.identity !== fallback ==> \result.identity === attempt.identity
  //@ ensures attempt.identity === fallback ==> \result.identity === ""
  const identity = typeof attempt.identity === "string" ? attempt.identity.trim() : attempt.identity;
  const wanted = typeof fallback === "string" ? fallback.trim() : fallback;
  const hash = typeof attempt.hash === "string" ? attempt.hash.trim() : attempt.hash;
  const candidate = typeof attempt.candidate === "string" ? attempt.candidate.trim() : attempt.candidate;
  return { identity: identity === wanted ? "" : identity, hash, candidate };
}

