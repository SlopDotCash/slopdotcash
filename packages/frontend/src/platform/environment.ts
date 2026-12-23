// spec/frontend/composition.md, "Sign-in keeps only a safe same-origin return destination"

export interface BuildFlags {
  readonly tier: string | undefined;
  readonly development: boolean;
  readonly localBackend: boolean;
}

/** @throws {never} */
export function buildFlags(): BuildFlags {
  const env: ImportMetaEnv = import.meta.env;
  const tier: unknown = env.VITE_SLOP_ENVIRONMENT;
  const localBackend: unknown = env.VITE_SLOP_LOCAL_BACKEND;
  return {
    tier: typeof tier === "string" ? tier.trim() : undefined,
    development: env.DEV,
    localBackend: typeof localBackend === "string" && localBackend.trim() === "1",
  };
}

/** @throws {never} */
export function pageOrigin(): string {
  return typeof location === "undefined" ? "" : location.origin;
}

/** @throws {URIError} */
export function loginPath(next: string): string {
  return next === "/" ? "/login" : `/login?next=${encodeURIComponent(next)}`;
}
