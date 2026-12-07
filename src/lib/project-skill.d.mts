export interface ProjectSkillManifest {
  readonly id: string;
  readonly skill?: { readonly id: string; readonly sourcePath: string };
  readonly reviewSkill?: { readonly id: string; readonly sourcePath: string };
  readonly repositories: ReadonlyArray<{ readonly id: string; readonly integrationBranch: string }>;
  readonly contribution: Readonly<Record<string, string>>;
}

export function renderProjectSkill(input: {
  readonly role: "contributor" | "reviewer";
  readonly templateFiles: Record<string, string | Uint8Array>;
  readonly manifest: ProjectSkillManifest;
  readonly registry: { readonly revision: number; readonly manifestSha256: string };
}): Record<string, Uint8Array>;

export function usesGeneratedSkills(manifest: { readonly skill: { readonly sourcePath: string } }): boolean;

export function publishesGeneratedSkills(manifest: {
  readonly skill: { readonly sourcePath: string };
  readonly contribution?: unknown;
}): boolean;
