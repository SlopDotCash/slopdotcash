// spec/backend/closureConsent.md, "The new form starts unchecked and an existing form reflects only its exact saved setting"; spec/backend/closureConsent.md, "Automatic closure covers slop.cash pull requests by default unless the maintainer opts into closing all pull requests"
import { Checkbox, Label } from "@repo/ui";

export type ClosureConsentProps = {
  value: string;
  onChange: (value: "true" | "false") => void;
  scope?: string;
  onScopeChange?: (value: "slop_only" | "all_prs") => void;
};

export function ClosureConsent({ value, onChange, scope = "slop_only", onScopeChange }: ClosureConsentProps) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex min-h-11 items-center gap-2.5">
        <Checkbox
          id="automatic-closure"
          name="automaticClosure"
          checked={value === "true"}
          onCheckedChange={(checked) => {
            const next = checked === true ? "true" : "false";
            onChange(next);
            if (next === "false") onScopeChange?.("slop_only");
          }}
        />
        <Label htmlFor="automatic-closure" className="text-copy leading-page font-bold">Slopbot may close Slop-skill PRs · authors can appeal</Label>
      </div>
      {value === "true" && onScopeChange !== undefined ? (
        <div className="flex min-h-10 items-center gap-2.5 pl-6">
          <Checkbox
            id="closure-scope-all"
            name="closureScope"
            checked={scope === "all_prs"}
            onCheckedChange={(checked) => onScopeChange(checked === true ? "all_prs" : "slop_only")}
          />
          <Label htmlFor="closure-scope-all" className="text-sm text-muted-foreground">Also allow closing non-slop.cash PRs (default: slop.cash PRs only)</Label>
        </div>
      ) : null}
    </div>
  );
}
