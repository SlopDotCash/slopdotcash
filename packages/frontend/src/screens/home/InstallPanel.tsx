// spec/frontend/presentation.md, "Home keeps distinct contribution and report entry points and generic agent setup"; spec/frontend/presentation.md, "Home offers a Contributor / Maintainer switch whose journey sets the heading, the prompt and every agent's skill address together"; spec/frontend/presentation.md, "Agent shortcuts sit beside the generic agent setup and opening one also copies the prompt"
import { type HomeAudience, skillPath } from "../../../gen/frontend__presentation.ts";
import { Button } from "@repo/ui";
import { cardTerms, maintainerTerms } from "../cards/terms.ts";
import { AgentPrompt, type AgentPromptProps } from "./AgentPrompt.tsx";
import { bootstrapPrompt } from "./agentLinks.ts";

export type InstallPanelProps = Pick<AgentPromptProps, "origin" | "onCopy"> & {
  journey: HomeAudience;
};

const instruction = "mt-10 mb-5 max-w-172 text-lg leading-body font-medium text-muted-foreground xl:text-lead";

export function InstallPanel({ origin, onCopy, journey }: InstallPanelProps) {
  const path = skillPath(journey);
  return (
    <div className="max-w-full min-w-0">
      {journey === "Maintainer" ? (
        <>
          <p className={instruction}>
            Contributors pay you when you reject their work. Anyone new puts {cardTerms.amount} behind their pull request. Merge it and they pay nothing. Reject it and your project gets {maintainerTerms.percent}% after card fees.
          </p>
          <Button asChild variant="primary">
            <a href="/slopbot">Add Slopbot to your repo</a>
          </Button>
          <p className={instruction}>Want more contributors to find your project? List it free. Paste into your agent.</p>
        </>
      ) : (
        <p className={instruction}>Paste into your agent.</p>
      )}
      <AgentPrompt openIn prompt={bootstrapPrompt(origin, path)} origin={origin} onCopy={onCopy} skillPath={path} />
    </div>
  );
}
