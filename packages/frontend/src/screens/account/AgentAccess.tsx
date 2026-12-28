// spec/contributor/agentKey.md, "Story: Connect an agent with a personal read key"; spec/contributor/agentKey.md, "An account holds at most one agent key in use, and creating one revokes the previous"; spec/frontend/presentation.md, "Settings keeps wallet and email controls expanded without account navigation tabs"; spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"
import { Alert, Button, CopyButton, Skeleton } from "@repo/ui";
import { useState } from "react";
import { formatDateTime } from "../../app/format.ts";
import { useAction, usePrivateOnce } from "../../app/hooks.ts";
import type { PageRuntime } from "../../app/runtime.vibe";
import { AGENT_KEY_NOTICE, type AgentKeyInfo, agentSetupLines, agentKeyReadKey, createAgentKey, loadAgentKeyStatus, revokeAgentKey } from "../../flows/account/agentKey.vibe";
import { pageOrigin } from "../../platform/environment.ts";

export function AgentAccess({ runtime, githubId }: { runtime: PageRuntime; githubId: string }) {
  const read = usePrivateOnce(runtime, agentKeyReadKey(githubId), () => loadAgentKeyStatus(githubId));
  const [changed, setChanged] = useState<AgentKeyInfo | null | undefined>(undefined);
  const [secret, setSecret] = useState<string | null>(null);
  const { busy, error, notice, setNotice, act } = useAction(runtime);
  const lines = agentSetupLines(pageOrigin(), secret ?? "<key>");
  if (read.status === "running") return <Skeleton shape="lines" count={2} label="Checking your agent key" />;
  if (read.status === "failed" || read.value === null) return <Alert variant="destructive">Your agent key status could not load. Reload the page.</Alert>;
  const key = changed === undefined ? read.value.key : changed;

  return (
    <div className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4">
      <p className="text-sm text-muted-foreground">{AGENT_KEY_NOTICE}</p>
      <p className="text-sm text-foreground">
        {key === null
          ? "No agent key is in use."
          : `A key created ${formatDateTime(key.createdAt)} is in use. ${key.lastUsedAt === null ? "It has not been used yet." : `Last used ${formatDateTime(key.lastUsedAt)}.`}`}
      </p>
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
        <div key={line} className="flex flex-col gap-1">
          <p className="text-xs font-medium text-foreground">{position === 0 ? "Claude Code" : "Other MCP clients"}</p>
          <div className="flex items-start gap-2">
            <pre className="min-w-0 flex-1 overflow-x-auto font-mono text-xs whitespace-pre-wrap wrap-anywhere text-foreground">{line}</pre>
            <CopyButton text={line} label={position === 0 ? "Copy Claude Code command" : "Copy MCP client configuration"} />
          </div>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          loading={busy}
          onClick={() =>
            void act(createAgentKey(githubId), (created) => {
              setSecret(created.secret);
              setChanged(created.key);
              setNotice(key === null ? "New agent key created." : "New agent key created. The previous key stopped working immediately.");
            })
          }
        >
          {key === null ? "Create agent key" : "Rotate agent key"}
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={busy || key === null}
          onClick={() =>
            void act(revokeAgentKey(githubId), () => {
              setSecret(null);
              setChanged(null);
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
