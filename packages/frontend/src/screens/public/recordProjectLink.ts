// spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates"
import { useOnce } from "../../app/hooks.ts";
import type { PageRuntime } from "../../app/runtime.vibe";
import { findProject, loadRegistry, type RegistryBoot } from "../../reads/registry.vibe";
import { projectRuntime } from "../projects/reads.vibe";

export function useRegistryBoot(runtime: PageRuntime): RegistryBoot | undefined {
  const registry = useOnce(projectRuntime(runtime), "registry", () => loadRegistry());
  return registry.status === "done" && registry.value.error === undefined ? registry.value : undefined;
}

export function recordProjectHref(boot: RegistryBoot | undefined, projectId: string): string {
  const trimmed = projectId.trim();
  const named = trimmed === "" ? projectId : trimmed;
  if (boot === undefined || findProject(boot, named) !== undefined) return `/projects/${encodeURIComponent(named)}`;
  return `/cycles?project=${encodeURIComponent(named)}`;
}
