// spec/settlement/publicRecords.md, "A member is named on the earnings board only while their own saved choice is yes and their account is open and public"; spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"
import { Alert, Button, Skeleton } from "@repo/ui";
import { useState } from "react";
import { retryOnce, useAction, usePrivateOnce } from "../../app/hooks.ts";
import type { PageRuntime } from "../../app/runtime.vibe";
import { type EarningsBoardName, changeEarningsBoardName, readEarningsBoardName } from "./earningsBoardName.vibe";

export function EarningsBoardSetting({ runtime, githubId }: { runtime: PageRuntime; githubId: string }) {
  const key = `earnings-board-name:${githubId}`;
  const read = usePrivateOnce(runtime, key, () => readEarningsBoardName(githubId));
  const [changed, setChanged] = useState<{ readonly forRead: EarningsBoardName; readonly value: EarningsBoardName } | undefined>(undefined);
  const { busy, error, act } = useAction(runtime);
  if (read.status === "running") return <Skeleton shape="lines" count={2} label="Checking your account" />;
  if (read.status === "failed") {
    return (
      <Alert variant="destructive" action={<Button variant="outline" size="sm" onClick={() => retryOnce(runtime, key)}>Retry</Button>}>
        {read.message}
      </Alert>
    );
  }
  const state = changed !== undefined && changed.forRead === read.value ? changed.value : read.value;
  return (
    <div className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4">
      <p className="text-sm text-muted-foreground">
        {state.shown ? "On. Your GitHub name shows beside what you were paid on the " : "Off. What you were paid counts on the "}
        <a href="/earnings-board" className="text-primary underline underline-offset-4">earnings board</a>
        {state.shown ? "." : " without your name."}
      </p>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      <Button
        variant={state.shown ? "outline" : "primary"}
        size="sm"
        className="self-start"
        loading={busy}
        onClick={() => act(changeEarningsBoardName(!state.shown, githubId), (value) => setChanged({ forRead: read.value, value }))}
      >
        {state.shown ? "Hide my name" : "Show my name"}
      </Button>
    </div>
  );
}
