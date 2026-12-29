// spec/frontend/presentation.md, "Agent shortcuts sit beside the generic agent setup and opening one also copies the prompt"; spec/ui/copy.md, "Copying starts from ready and reports the browser's answer"; spec/ui/copy.md, "Success settles back to ready; failure stays until the next attempt"
import { AgentMark, CommandBlock, cn, focusRing } from "@repo/ui";
import { useState } from "react";
import { agentLinks } from "./agentLinks.ts";

export type AgentPromptProps = {
  prompt: string;
  origin: string;
  onCopy: (text: string) => Promise<void>;
  openIn?: boolean;
  skillPath?: string;
};

const copyLabels = { ready: "Copy", copied: "Copied", failed: "Select text" } as const;

export function AgentPrompt({ prompt, origin, onCopy, openIn = false, skillPath }: AgentPromptProps) {
  const [failedFor, setFailedFor] = useState<string | null>(null);
  const copyOnOpen = () =>
    void onCopy(prompt).then(
      () => setFailedFor(null),
      () => setFailedFor(prompt),
    );
  return (
    <div className="w-full min-w-0 max-w-220">
      <CommandBlock layout="inline" command={prompt} label="Agent prompt" copyLabel="Copy agent prompt" copyLabels={copyLabels} restAfter={1600} onCopy={onCopy} />
      {openIn ? (
        <div className="mt-4.5 flex flex-wrap items-center gap-x-3.5 gap-y-2.5 text-copy leading-page text-muted-foreground max-sm:flex-col max-sm:items-start">
          <span>Open in</span>
          <ul className="flex flex-wrap gap-2 max-sm:grid max-sm:grid-cols-5">
            {agentLinks(prompt, origin, skillPath).map((link) => (
              <li key={link.agent}>
                <a
                  href={link.href}
                  title={link.agent}
                  target={link.newTab ? "_blank" : undefined}
                  rel={link.newTab ? "noreferrer" : undefined}
                  onClick={copyOnOpen}
                  className={cn(focusRing, "grid size-11 place-items-center rounded-lg border border-foreground/22 text-foreground hover:border-primary hover:bg-primary/8 hover:text-primary focus-visible:border-primary focus-visible:text-primary motion-safe:transition-colors motion-safe:duration-fast motion-safe:ease-standard")}
                >
                  <AgentMark agent={link.agent} />
                </a>
              </li>
            ))}
          </ul>
          {failedFor === prompt ? (
            <p role="alert" className="w-full text-destructive">
              The prompt could not be copied. Use the Copy button above, then paste it into the agent.
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
