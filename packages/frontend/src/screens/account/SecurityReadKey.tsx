// spec/security/privacy.md, "A read key reads only what its account reads, on two GET routes, and nothing else"; spec/frontend/presentation.md, "Settings keeps wallet and email controls expanded without account navigation tabs"
import { Alert, Button, CopyButton, Skeleton } from "@repo/ui";
import { useState } from "react";
import { useAction, useMounted } from "../../app/hooks.ts";
import type { PageRuntime } from "../../app/runtime.vibe";
import { createSecurityReadKey, loadSecurityReadKeyStatus, revokeSecurityReadKey, SECURITY_READ_KEY_NOTICE } from "../../flows/account/securityReadKey.vibe";
import { formatDate } from "../projects/summary.ts";

export function SecurityReadKey({ runtime, githubId }: { runtime: PageRuntime; githubId: string }) {
  const [checks, setChecks] = useState(0);
  return <KeyBody key={`${githubId}:${checks}`} runtime={runtime} githubId={githubId} onRetryCheck={() => setChecks((value) => value + 1)} />;
}

function KeyBody({ runtime, githubId, onRetryCheck }: { runtime: PageRuntime; githubId: string; onRetryCheck: () => void }) {
  const loaded = useMounted(runtime, () => loadSecurityReadKeyStatus(githubId));
  const [secret, setSecret] = useState<string | null>(null);
  const [revoked, setRevoked] = useState(false);
  const { busy, error, notice, setNotice, act } = useAction(runtime);

  if (loaded.status === "running") {
    return (
      <div className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4">
        <p className="text-sm text-muted-foreground">{SECURITY_READ_KEY_NOTICE}</p>
        <Skeleton shape="lines" count={1} label="Checking your key" />
      </div>
    );
  }
  if (loaded.status === "failed") {
    return (
      <div className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4">
        <p className="text-sm text-muted-foreground">{SECURITY_READ_KEY_NOTICE}</p>
        <Alert variant="destructive" action={<Button variant="outline" size="sm" onClick={onRetryCheck}>Retry</Button>}>
          {loaded.message}
        </Alert>
      </div>
    );
  }

  const stored = !revoked && loaded.value.key !== null ? loaded.value.key : null;
  const hasKey = secret !== null || stored !== null;

  return (
    <div className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4">
      <p className="text-sm text-muted-foreground">{SECURITY_READ_KEY_NOTICE}</p>
      {secret === null && stored !== null ? (
        <p className="text-sm text-foreground">Key created {formatDate(stored.createdAt)} · Last used {stored.lastUsedAt === null ? "never" : formatDate(stored.lastUsedAt)}</p>
      ) : null}
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {notice ? <p role="status" className="text-sm text-foreground">{notice}</p> : null}
      {secret !== null ? (
        <div className="flex flex-col gap-2 rounded-md border border-border bg-muted/40 p-3">
          <p className="text-xs font-medium text-foreground">Copy this key now. It is shown only once.</p>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 font-mono text-xs break-all text-foreground">{secret}</code>
            <CopyButton text={secret} label="Copy security read key" />
          </div>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          loading={busy}
          onClick={() =>
            void act(createSecurityReadKey(githubId), (created) => {
              setSecret(created);
              setRevoked(false);
              setNotice("New personal security read key created. Any previous key stopped working immediately.");
            })
          }
        >
          {hasKey ? "Rotate read key" : "Create read key"}
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={busy || !hasKey}
          onClick={() =>
            void act(revokeSecurityReadKey(githubId), () => {
              setSecret(null);
              setRevoked(true);
              setNotice("Security read key revoked.");
            })
          }
        >
          Revoke key
        </Button>
      </div>
    </div>
  );
}
