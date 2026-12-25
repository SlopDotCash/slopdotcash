// spec/frontend/presentation.md, "Setup readiness shows authority, Slopbot, security and funding separately"; spec/backend/projects.md, "The setup check activates a paused project that passes every check"; spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"
import type { SetupStatus } from "@repo/backend/client";
import { Effect } from "effect";
import { useRef, useState } from "react";
import type { PageRuntime } from "../../../app/runtime.vibe";
import type { PoolKind } from "../../../../gen/frontend__fundPool.ts";
import { useRun } from "../proposal/run.ts";
import { followSetup, type SetupView, setupUnfinished } from "./check.vibe";
import { SetupSummary } from "./SetupSummary.tsx";

export type SetupStatusPanelProps = {
  runtime: PageRuntime;
  projectId: string;
  kind: PoolKind;
  actorId: string;
  generation?: string;
  initial?: SetupStatus;
  onSetup?: (setup: SetupStatus | null) => void;
  showProjectLink?: boolean;
};

interface Attempt {
  readonly count: number;
  readonly requestScan: boolean;
}

function ActorSetup({ runtime, projectId, kind, actorId, generation = "initial", initial, onSetup, showProjectLink }: SetupStatusPanelProps) {
  const [view, setView] = useState<SetupView>({ setup: initial ?? null, busy: initial === undefined, error: null });
  const [attempt, setAttempt] = useState<Attempt>({ count: 0, requestScan: false });
  const latestRef = useRef(view);
  const startedRef = useRef(new Set<string>());
  const key = `setup:${projectId}:${actorId}:${generation}:${attempt.count}`;
  const show = (next: SetupView) =>
    Effect.sync(() => {
      latestRef.current = next;
      setView(next);
      onSetup?.(next.setup);
    });
  const follow = () => {
    const started = startedRef.current.has(key);
    const checkFirst = started ? latestRef.current.busy || latestRef.current.setup === null : attempt.count > 0 || initial === undefined;
    startedRef.current.add(key);
    return followSetup({ projectId, actorId, requestScan: attempt.requestScan && !started, initial: latestRef.current.setup, checkFirst }, show);
  };
  const run = useRun(runtime, key, follow, setupUnfinished);
  const shown: SetupView = run?.status === "failed" ? { ...view, busy: false, error: run.message } : view;
  const check = (requestScan: boolean) => {
    if (!shown.busy) setAttempt(({ count }) => ({ count: count + 1, requestScan }));
  };
  return <SetupSummary projectId={projectId} kind={kind} view={shown} onCheck={check} showProjectLink={showProjectLink} />;
}

export function SetupStatusPanel(props: SetupStatusPanelProps) {
  return <ActorSetup key={`${props.projectId}:${props.actorId}:${props.generation ?? "initial"}`} {...props} />;
}
