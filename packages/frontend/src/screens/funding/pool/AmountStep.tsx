// spec/frontend/fundPool.md, "Saving the amount changes the reward alone"; spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { Alert, Button } from "@repo/ui";
import { useState } from "react";
import { focusField, TextField } from "../../setup/fields/ProjectFields.tsx";
import { RewardAssetFields } from "../../setup/fields/RewardAssetFields.tsx";
import { poolPaidOn, rewardSymbol } from "../../setup/fields/rewardAsset.ts";
import { type Managed, reviewOf, untouched, withField } from "../../setup/update/revision.ts";
import { cycleMonth, type RewardChange, rewardChange } from "./amount.ts";

export type AmountStepProps = {
  managed: Managed;
  nowMs: number;
  saving?: boolean;
  error?: string;
  onSave: (change: RewardChange) => void;
  onCancel?: () => void;
};

const fieldNames = { monthlyAmount: "monthlyPool", tokenAddress: "rewardAssetAddress", tokenSymbol: "rewardAssetSymbol" } as const;
const ownFields = ["monthlyAmount", "tokenAddress", "tokenSymbol"] as const;

export function AmountStep({ managed, nowMs, saving = false, error, onSave, onCancel }: AmountStepProps) {
  const [edit, setEdit] = useState(() => withField(untouched, "fundingMode", "monthly", managed.revision));
  if (edit.baseRevision !== managed.revision) setEdit({ ...edit, baseRevision: managed.revision });
  const [attempted, setAttempted] = useState(false);
  const review = reviewOf(managed, edit, new Date(nowMs));
  const { choice } = review;
  const change = rewardChange(managed, review);
  const shown = (field: (typeof ownFields)[number]) => (attempted ? review.errors[field] : undefined);
  const update = (field: "network" | "assetKind" | "tokenAddress" | "tokenSymbol" | "monthlyAmount", value: string) => setEdit((latest) => withField(latest, field, value, managed.revision));
  const submit = () => {
    setAttempted(true);
    const invalid = ownFields.find((field) => review.errors[field] !== undefined);
    if (invalid !== undefined) return focusField(fieldNames[invalid]);
    if (!poolPaidOn(choice.network)) return focusField("settlementChain");
    if (change === undefined) return onCancel?.();
    onSave(change);
  };
  return (
    <form
      noValidate
      aria-label="Monthly amount"
      className="flex max-w-120 flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (!saving) submit();
      }}
    >
      <TextField
        label={`Amount a month (${rewardSymbol(choice)})`}
        name="monthlyPool"
        inputMode="decimal"
        value={choice.monthlyAmount}
        disabled={saving}
        error={shown("monthlyAmount")}
        hint={`Starts in ${cycleMonth(review.nextCycle)}.`}
        onChange={(value) => update("monthlyAmount", value)}
      />
      <RewardAssetFields pool choice={choice} networkFixed={review.assetFixed} error={shown} disabled={saving} onChange={update} />
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" loading={saving}>
          Save amount
        </Button>
        {onCancel ? (
          <Button type="button" variant="ghost" disabled={saving} onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}
