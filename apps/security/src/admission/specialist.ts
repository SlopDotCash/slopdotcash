//@ backend dafny
// spec/security/admission.md, "The primary review decides and an ambiguous or high-risk finding needs the specialist"

/** @throws {never} */
export function scanNeedsSpecialist(verdict: string, risk: string, flaggedThreat: boolean, seriousFinding: boolean, unreleasedArtifact: boolean): boolean {
  //@ ensures \result <==> (verdict.trim().toLowerCase() !== "no-findings" || risk.trim().toLowerCase() !== "low" || flaggedThreat || seriousFinding || unreleasedArtifact)
  //@ ensures (verdict.trim().toLowerCase() === "no-findings" && risk.trim().toLowerCase() === "low" && !flaggedThreat && !seriousFinding && !unreleasedArtifact) ==> !\result
  return verdict.trim().toLowerCase() !== "no-findings" || risk.trim().toLowerCase() !== "low" || flaggedThreat || seriousFinding || unreleasedArtifact;
}
