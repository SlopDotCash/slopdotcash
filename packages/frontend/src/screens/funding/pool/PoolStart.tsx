// spec/frontend/fundPool.md, "Every way into a pool leads to this page"
import { Alert, Button } from "@repo/ui";
import type { OwnerAccess } from "./ownerAccess.vibe";

export type PoolStartProps = {
  slug: string;
  amountSaved: boolean;
  access: OwnerAccess | undefined;
  onRetry: () => void;
};

export function PoolStart({ slug, amountSaved, access, onRetry }: PoolStartProps) {
  return (
    <section id="project-vault" aria-label="Monthly pool" className="flex flex-col gap-3 rounded-lg border border-border p-4">
      <p className="text-foreground">
        {amountSaved ? "The monthly amount is saved. The pool has no vault yet." : "This project is points only. With a paid pool, the people whose work you merge share a monthly amount."}
      </p>
      {access?.kind === "Owner" ? (
        <Button asChild className="self-start">
          <a href={`/projects/${slug}/fund`}>Set up a paid pool</a>
        </Button>
      ) : null}
      {access?.kind === "NotOwner" ? <p className="text-sm text-muted-foreground">{access.message}</p> : null}
      {access?.kind === "Failed" ? (
        <Alert
          variant="destructive"
          action={
            <Button variant="outline" size="sm" onClick={onRetry}>
              Retry
            </Button>
          }
        >
          {access.message}
        </Alert>
      ) : null}
    </section>
  );
}
