// spec/backend/projects.md, "An external prize opens through self-service with its rules, its event window and its founder's pledge, before the event starts"
import { Status } from "@repo/ui";
import type { Proposal, ProposalField } from "../../../flows/projects/proposal.ts";
import { TextField } from "../fields/ProjectFields.tsx";

export type ExternalPrizeFieldsProps = {
  proposal: Proposal;
  shown: (field: ProposalField) => string | undefined;
  onChange: (field: Exclude<ProposalField, "repository">, value: string) => void;
};

export function ExternalPrizeFields({ proposal: p, shown, onChange }: ExternalPrizeFieldsProps) {
  return (
    <div className="flex flex-col gap-4">
      <Status presentation={{ tone: "Caution", icon: "Wallet", label: "External prize · not paid by Slop" }} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Prize or event name" name="prizeName" placeholder="Partner Hackathon 2027" value={p.prizeName} error={shown("prizeName")} onChange={(value) => onChange("prizeName", value)} />
        <TextField label="Organizer" name="prizeOrganizer" placeholder="Organizer name" value={p.prizeOrganizer} error={shown("prizeOrganizer")} onChange={(value) => onChange("prizeOrganizer", value)} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Advertised prize" name="prizeAmountDisplay" placeholder="$50,000" value={p.prizeAmountDisplay} error={shown("prizeAmountDisplay")} onChange={(value) => onChange("prizeAmountDisplay", value)} />
        <TextField
          label="Founder's pledge (%)"
          name="prizeFounderPledge"
          inputMode="decimal"
          placeholder="20"
          hint="Share of any prize pledged to outside contributors. Cannot be lowered once the event starts; founder earns nothing from the contributor pool."
          value={p.prizeFounderPledge}
          error={shown("prizeFounderPledge")}
          onChange={(value) => onChange("prizeFounderPledge", value)}
        />
      </div>
      <TextField label="Rules URL (HTTPS)" name="prizeRulesUrl" type="url" placeholder="https://example.org/rules" value={p.prizeRulesUrl} error={shown("prizeRulesUrl")} onChange={(value) => onChange("prizeRulesUrl", value)} />
      <TextField label="Rules SHA-256" name="prizeRulesSha256" placeholder="64-character lowercase hex digest" value={p.prizeRulesSha256} error={shown("prizeRulesSha256")} onChange={(value) => onChange("prizeRulesSha256", value)} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Event start (UTC)" name="prizeStartAt" type="datetime-local" value={p.prizeStartAt} error={shown("prizeStartAt")} onChange={(value) => onChange("prizeStartAt", value)} />
        <TextField label="Deadline (UTC)" name="prizeDeadlineAt" type="datetime-local" value={p.prizeDeadlineAt} error={shown("prizeDeadlineAt")} onChange={(value) => onChange("prizeDeadlineAt", value)} />
      </div>
    </div>
  );
}
