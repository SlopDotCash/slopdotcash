// spec/frontend/presentation.md, "Setup presents Project, Rewards and Review with both skill previews"
import { Button, initialOf, PageHeader } from "@repo/ui";
import { FolderGit2 } from "lucide-react";
import { useState } from "react";
import { projectImage } from "../../../gen/frontend__presentation.ts";
import type { ShownProject } from "./project.schema.ts";

export type ProjectHeaderProps = {
  project: Pick<ShownProject, "name" | "description" | "image" | "repositories" | "repositoryUrl">;
};

/** @throws {URIError} */
function ownerAvatar(project: ProjectHeaderProps["project"]): string {
  const repository = project.repositories[0];
  const alias = repository?.aliases?.at(-1);
  const owner = ((alias?.split("/")[0] ? alias : repository?.id) ?? "").split("/")[0] ?? "";
  return owner ? `https://avatars.githubusercontent.com/${encodeURIComponent(owner)}?size=96` : "";
}

function ProjectImage({ project }: ProjectHeaderProps) {
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set());
  const avatar = ownerAvatar(project);
  const src = [projectImage(project.image ?? "", avatar), avatar].find((choice) => choice !== "" && !failed.has(choice));
  if (src === undefined) {
    return (
      <span aria-hidden="true" className="flex size-12 items-center justify-center rounded-md bg-muted text-xl font-medium text-muted-foreground">
        {initialOf(project.name)}
      </span>
    );
  }
  return <img key={src} src={src} alt="" aria-hidden="true" decoding="async" width={48} height={48} className="size-12 shrink-0 rounded-md bg-muted object-cover" onError={() => setFailed((known) => new Set(known).add(src))} />;
}

export function ProjectHeader({ project }: ProjectHeaderProps) {
  return (
    <PageHeader
      title={project.name}
      icon={<ProjectImage project={project} />}
      lead={project.description}
      actions={
        <Button asChild variant="ghost" size="icon">
          <a href={project.repositoryUrl} aria-label={`View ${project.name} on GitHub`} title="View on GitHub" target="_blank" rel="noopener noreferrer">
            <FolderGit2 aria-hidden className="size-5" />
          </a>
        </Button>
      }
    />
  );
}
