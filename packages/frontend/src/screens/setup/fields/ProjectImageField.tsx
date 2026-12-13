// spec/frontend/presentation.md, "Setup presents Project, Rewards and Review with both skill previews"
import { Avatar, FileField } from "@repo/ui";
import { Cause, Effect, Exit } from "effect";
import { ImagePlus } from "lucide-react";
import { useState } from "react";
import { projectImage } from "../../../../gen/frontend__presentation.ts";
import { projectImageOf } from "./image.vibe";

export type ProjectImageFieldProps = {
  value: string;
  onChange: (value: string) => void;
  ownerLogin?: string;
};

/** @throws {never} */
export function ownerAvatar(login: string): string {
  const trimmed = login.trim();
  return trimmed === "" ? "" : `https://avatars.githubusercontent.com/${encodeURIComponent(trimmed)}?size=128`;
}

function refusal(cause: Cause.Cause<unknown>): string {
  const error: unknown = Cause.squash(cause);
  return typeof error === "object" && error !== null && "message" in error && typeof error.message === "string" ? error.message : "The image could not be read.";
}

export function ProjectImageField({ value, onChange, ownerLogin = "" }: ProjectImageFieldProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const choose = async (file: File) => {
    if (busy) return;
    setBusy(true);
    setError("");
    const exit = await Effect.runPromiseExit(projectImageOf(file));
    setBusy(false);
    if (Exit.isSuccess(exit)) onChange(exit.value);
    else setError(refusal(exit.cause));
  };
  const preview =
    value !== "" ? (
      <img src={value} alt="Project avatar preview" width={64} height={64} />
    ) : ownerLogin ? (
      <Avatar name={ownerLogin} src={projectImage(value, ownerAvatar(ownerLogin))} size="lg" className="size-full" />
    ) : undefined;
  return (
    <div className="flex flex-col gap-2">
      <FileField
        id="project-image"
        aria-label="Project image (optional)"
        accept="image/png,image/jpeg,image/webp"
        chooseLabel={value !== "" ? "Replace image" : "Project image"}
        icon={<ImagePlus aria-hidden className="size-4" />}
        preview={preview}
        file={value !== "" ? "Custom image" : undefined}
        removeLabel="Remove image"
        loading={busy}
        invalid={error !== ""}
        onFiles={(files) => {
          const file = files[0];
          if (file) void choose(file);
        }}
        onRemove={() => onChange("")}
      />
      {busy ? <p role="status">Preparing image…</p> : null}
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    </div>
  );
}
