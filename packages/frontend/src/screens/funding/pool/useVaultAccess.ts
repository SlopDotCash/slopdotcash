// spec/frontend/fundPool.md, "Every way into a pool leads to this page"
import { useState } from "react";
import type { PageRuntime } from "../../../app/runtime.vibe";
import { useRun } from "../../setup/proposal/run.ts";
import { accessUnchecked, type OwnerAccess, ownerAccess } from "./ownerAccess.vibe";

export interface VaultAccess {
  readonly access: OwnerAccess | undefined;
  readonly retry: () => void;
}

export function useVaultAccess(runtime: PageRuntime, projectId: string, githubId: string | undefined): VaultAccess {
  const [attempt, setAttempt] = useState(0);
  const read = useRun(runtime, githubId === undefined ? undefined : `vaultOwner:${projectId}:${githubId}:${attempt}`, () => ownerAccess(projectId, githubId ?? ""), accessUnchecked);
  const access: OwnerAccess | undefined = read?.status === "failed" ? { kind: "Failed", message: read.message } : read?.status === "done" ? read.value : undefined;
  return { access, retry: () => setAttempt((count) => count + 1) };
}
