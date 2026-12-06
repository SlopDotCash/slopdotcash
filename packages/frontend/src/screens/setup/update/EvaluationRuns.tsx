// spec/backend/evaluationOptIn.md, "The settings control shows only the saved Yes and saves the owner's choice"
import { Checkbox, Label } from "@repo/ui";

export type EvaluationRunsProps = {
  value: string;
  onChange: (value: "true" | "false") => void;
};

export function EvaluationRuns({ value, onChange }: EvaluationRunsProps) {
  return (
    <div className="flex min-h-11 items-center gap-2.5">
      <Checkbox id="evaluation-runs" name="evaluationRuns" checked={value === "true"} onCheckedChange={(checked) => onChange(checked === true ? "true" : "false")} />
      <Label htmlFor="evaluation-runs" className="text-copy leading-page font-bold">Accept evaluation runs · Slopbot labels them slopbot:evaluation</Label>
    </div>
  );
}
