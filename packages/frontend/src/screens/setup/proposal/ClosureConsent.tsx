// spec/backend/closureConsent.md, "The new form starts unchecked and an existing form reflects only its exact saved setting"
import { Checkbox, Label } from "@repo/ui";

export type ClosureConsentProps = {
  value: string;
  onChange: (value: "true" | "false") => void;
};

export function ClosureConsent({ value, onChange }: ClosureConsentProps) {
  return (
    <div className="flex min-h-11 items-center gap-2.5">
      <Checkbox id="automatic-closure" name="automaticClosure" checked={value === "true"} onCheckedChange={(checked) => onChange(checked === true ? "true" : "false")} />
      <Label htmlFor="automatic-closure" className="text-copy leading-page font-bold">Slopbot may close Slop-skill PRs · authors can appeal</Label>
    </div>
  );
}
