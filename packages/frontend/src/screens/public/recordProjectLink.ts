// spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates"
import { useOnce } from "../../app/hooks.ts";
import type { PageRuntime } from "../../app/runtime.vibe";
import { findProject, loadRegistry, type RegistryBoot } from "../../reads/registry.vibe";
import { projectRuntime } from "../projects/reads.vibe";

export function useRegistryBoot(runtime: PageRuntime): RegistryBoot | undefined {
  const registry = useOnce(projectRuntime(runtime), "registry", () => loadRegistry());
  return registry.status === "done" && registry.value.error === undefined ? registry.value : undefined;
}

const pathSegment = (value: string): string => (value === "." || value === ".." ? value.replaceAll(".", "%2E") : encodeURIComponent(value));

export function recordProjectHref(boot: RegistryBoot | undefined, projectId: string): string {
  if (boot === undefined || findProject(boot, projectId) !== undefined) return `/projects/${pathSegment(projectId)}`;
  return `/cycles?project=${encodeURIComponent(projectId)}`;
}
