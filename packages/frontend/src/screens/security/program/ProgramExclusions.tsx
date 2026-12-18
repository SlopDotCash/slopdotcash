// spec/security/terms.md, "Exclusions are frozen with the terms and stay advice"
import { SECURITY_DEFAULT_EXCLUSIONS, programExclusions } from "@repo/security/client";

export type ProgramExclusionsProps = {
  scope: { readonly excludedFindings?: ReadonlyArray<string> };
};

function ExclusionList({ id, title, lines }: { id: string; title: string; lines: ReadonlyArray<string> }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 id={id} className="text-lg leading-snug font-bold tracking-tight text-foreground">
        {title}
      </h3>
      <ul aria-labelledby={id} className="flex list-disc flex-col gap-1 pl-5 text-sm">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </div>
  );
}

export function ProgramExclusions({ scope }: ProgramExclusionsProps) {
  const seen = new Set(SECURITY_DEFAULT_EXCLUSIONS.map((line) => line.trim().toLowerCase()));
  const owner = programExclusions(scope).filter((line) => {
    const key = line.trim().toLowerCase();
    if (key === "" || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return (
    <>
      <ExclusionList id="security-exclusions" title="Does not qualify" lines={SECURITY_DEFAULT_EXCLUSIONS} />
      {owner.length > 0 ? <ExclusionList id="security-program-exclusions" title="Also does not qualify for this program" lines={owner} /> : null}
    </>
  );
}
