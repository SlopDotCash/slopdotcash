// spec/settlement/publicRecords.md, "A member is named on the earnings board only while their own saved choice is yes and their account is open and public"
import { Alert, Button, Skeleton } from "@repo/ui";
import { useState } from "react";
import { useAction } from "../../app/hooks.ts";
import type { PageRuntime } from "../../app/runtime.vibe";
import { type EarningsBoardName, changeEarningsBoardName, watchEarningsBoardName } from "./earningsBoardName.vibe";
import { useView } from "./useView.ts";

export function EarningsBoardSetting({ runtime }: { runtime: PageRuntime }) {
  const loaded = useView(runtime, watchEarningsBoardName);
  const [changed, setChanged] = useState<EarningsBoardName | undefined>(undefined);
  const { busy, error, act } = useAction(runtime);
  const state = changed ?? loaded;
  if (state === undefined) return <Skeleton shape="lines" count={2} label="Checking your account" />;
  if (state === null) return <Alert variant="destructive">The earnings board setting could not load. Reload the page.</Alert>;
  return (
    <div className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4">
      <p className="text-sm text-muted-foreground">
        {state.shown ? "On. Your GitHub name shows beside what you were paid on the " : "Off. What you were paid counts on the "}
        <a href="/earnings-board" className="text-primary underline underline-offset-4">earnings board</a>
        {state.shown ? "." : " without your name."}
      </p>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      <Button variant={state.shown ? "outline" : "primary"} size="sm" className="self-start" loading={busy} onClick={() => act(changeEarningsBoardName(!state.shown), setChanged)}>
        {state.shown ? "Hide my name" : "Show my name"}
      </Button>
    </div>
  );
}
