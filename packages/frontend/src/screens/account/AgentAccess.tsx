// spec/contributor/agentKey.md, "Story: Connect an agent with a personal read key"; spec/frontend/presentation.md, "Settings keeps wallet and email controls expanded without account navigation tabs"
import { Alert, Button, CopyButton } from "@repo/ui";
import { useState } from "react";
import { useAction } from "../../app/hooks.ts";
import type { PageRuntime } from "../../app/runtime.vibe";
import { AGENT_KEY_NOTICE, agentSetupLines, createAgentKey, revokeAgentKey } from "../../flows/account/agentKey.vibe";
import { pageOrigin } from "../../platform/environment.ts";

export function AgentAccess({ runtime, githubId }: { runtime: PageRuntime; githubId: string }) {
  const [secret, setSecret] = useState<string | null>(null);
  const { busy, error, notice, setNotice, act } = useAction(runtime);
  const lines = agentSetupLines(pageOrigin(), secret ?? "<key>");

  return (
    <div className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4">
      <p className="text-sm text-muted-foreground">{AGENT_KEY_NOTICE}</p>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {notice ? <p role="status" className="text-sm text-foreground">{notice}</p> : null}
      {secret !== null ? (
        <div className="flex flex-col gap-2 rounded-md border border-border bg-muted/40 p-3">
          <p className="text-xs font-medium text-foreground">Copy this key now. It is shown only once.</p>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 font-mono text-xs break-all text-foreground">{secret}</code>
            <CopyButton text={secret} label="Copy agent key" />
          </div>
        </div>
      ) : null}
      {lines.map((line, position) => (
        <div key={line} className="flex items-start gap-2">
          <pre className="min-w-0 flex-1 overflow-x-auto font-mono text-xs whitespace-pre-wrap break-all text-foreground">{line}</pre>
          <CopyButton text={line} label={position === 0 ? "Copy Claude Code command" : "Copy MCP client configuration"} />
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          loading={busy}
          onClick={() =>
            void act(createAgentKey(githubId), (created) => {
              setSecret(created);
              setNotice("New agent key created. Any previous key stopped working immediately.");
            })
          }
        >
          {secret === null ? "Create agent key" : "Rotate agent key"}
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() =>
            void act(revokeAgentKey(githubId), () => {
              setSecret(null);
              setNotice("Agent key revoked.");
            })
          }
        >
          Revoke key
        </Button>
      </div>
    </div>
  );
}
