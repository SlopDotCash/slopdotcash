// spec/backend/accounts.md, "A web sign-in consumes one web assertion and opens a public membership"; spec/backend/walletSignIn.md, "Story: Sign in with an authorized payout wallet when GitHub cannot vouch"; spec/backend/accounts.md, "An ordinary sign-in cannot reopen a closed account; explicit reopening can"; spec/frontend/composition.md, "Sign-in keeps only a safe same-origin return destination"
import { cn, PageHeader, Skeleton, shell } from "@repo/ui";
import { LogIn } from "lucide-react";
import { useState } from "react";
import type { PageProps } from "../../app/pages.ts";
import type { SessionShown } from "../../app/runtime.vibe";
import { loginHrefFor, useSession } from "../../app/useSession.ts";
import { parseNext } from "../../session/loginReturn.ts";
import { openSignInWindow } from "./browserWindow.ts";
import { JoinPoints, type JoinPointsProps } from "./JoinPoints.tsx";
import { loginRuntime, startSignIn, watchSignIn } from "./signIn.vibe";
import { useView } from "./useView.ts";
import { WalletSignIn, type WalletSignInProps } from "./WalletSignIn.tsx";
import { signInWithWallet, watchWalletOffers } from "./walletAccess.vibe";

export type LoginViewProps = Omit<JoinPointsProps, "session"> & {
  /** The settled session: signed in shows the redirect in place of the sign-in. */
  session: JoinPointsProps["session"] | "signedIn";
  wallet?: WalletSignInProps;
};

const loginClass = cn(shell, "flex max-w-120 flex-1 flex-col gap-8 py-[clamp(2rem,8vh,6rem)] max-md:gap-6");

/** The login page: GitHub sign-in, then the redirect to where the visitor was going. */
export function LoginView({ session, wallet, ...join }: LoginViewProps) {
  return (
    <main className={loginClass} data-ui-reveal="">
      <PageHeader title={session === "signedIn" ? "Signed in" : "Log in"} icon={<LogIn />} />
      {session === "signedIn" ? <p role="status">Redirecting…</p> : <JoinPoints session={session} {...join} />}
      {session !== "signedIn" && join.elsewhere === undefined && wallet !== undefined ? <WalletSignIn {...wallet} /> : null}
    </main>
  );
}

function elsewhereOf(shown: SessionShown): JoinPointsProps["elsewhere"] {
  const { origins, pageOrigin } = shown.deployment;
  if (origins.browserOrigins.has(pageOrigin)) return undefined;
  const next = parseNext(location.search, pageOrigin);
  return { href: loginHrefFor(shown, next.tag === "SameOriginPath" ? next.path : "/"), host: new URL(origins.site).hostname };
}

const idle = { waiting: false, message: "", closedAccount: false };

export function LoginPage({ runtime }: PageProps) {
  const shown = useSession(runtime);
  const login = loginRuntime(runtime);
  const attempt = useView(login, watchSignIn) ?? idle;
  const offers = useView(login, watchWalletOffers) ?? [];
  const [busy, setBusy] = useState<number | undefined>(undefined);
  const [message, setMessage] = useState("");
  if (shown === undefined) {
    return (
      <main className={loginClass} aria-busy="true">
        <span role="status" aria-label="Checking session" className="sr-only">
          Checking session
        </span>
        <div className="flex items-center gap-3">
          <Skeleton className="size-8 rounded-md" />
          <Skeleton className="h-9 w-36" />
        </div>
        <div className="flex flex-col gap-4">
          <Skeleton className="h-5 w-64 max-w-full" />
          <Skeleton className="h-12 w-full rounded-md" />
        </div>
      </main>
    );
  }
  const local = shown.deployment.localBackendOrigin !== undefined;
  return (
    <LoginView
      session={shown.view.status}
      attempt={attempt}
      elsewhere={elsewhereOf(shown)}
      onStart={(reopen) => void login.runPromiseExit(startSignIn(reopen, openSignInWindow(local)))}
      wallet={{
        offers: offers.map((offer) => ({ id: offer.id, name: offer.name, family: offer.family })),
        busy,
        message,
        onSign: (offer) => {
          setBusy(offer.id);
          setMessage("");
          void login.runPromise(signInWithWallet(offer.id, offer.family)).then((problem) => {
            setBusy(undefined);
            setMessage(problem);
          });
        },
      }}
    />
  );
}
