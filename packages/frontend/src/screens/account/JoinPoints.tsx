// spec/backend/accounts.md, "A web sign-in consumes one web assertion and opens a public membership"; spec/backend/accounts.md, "An ordinary sign-in cannot reopen a closed account; explicit reopening can"; spec/backend/accounts.md, "Active memberships are public and a hide request is refused"
import { Button } from "@repo/ui";
import { Eye, LogIn } from "lucide-react";
import type { SignInState } from "./signIn.vibe";

export type JoinPointsProps = {
  session: "checking" | "failed" | "signedOut";
  attempt: SignInState;
  elsewhere?: { readonly href: string; readonly host: string };
  onStart: (reopen: boolean) => void;
  disabled?: boolean;
};

export function JoinPoints({ session, attempt, elsewhere, onStart, disabled }: JoinPointsProps) {
  if (elsewhere) {
    return (
      <Button asChild className="w-full">
        <a href={elsewhere.href} aria-label={`Continue with GitHub on ${elsewhere.host}`}>
          <LogIn aria-hidden className="size-4.5" />
          Continue with GitHub
        </a>
      </Button>
    );
  }
  return (
    <div className="flex flex-col">
      {session === "failed" ? <p role="status" className="mb-4">Could not check your session. Sign in again.</p> : null}
      <p className="mb-4">
        <Eye aria-hidden className="inline size-4" /> Membership and X link are public
      </p>
      <Button className="w-full" loading={attempt.waiting} disabled={session === "checking" || disabled} onClick={() => onStart(attempt.closedAccount)}>
        {attempt.waiting ? null : <LogIn aria-hidden className="size-4.5" />}
        {attempt.waiting ? "Waiting for GitHub…" : attempt.closedAccount ? "Reopen account" : "Continue with GitHub"}
      </Button>
      {attempt.message ? (
        <p role="status" className="mt-3 text-sm text-muted-foreground">
          {attempt.message}
        </p>
      ) : null}
    </div>
  );
}
