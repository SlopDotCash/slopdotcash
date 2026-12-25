// spec/frontend/routes.md, "Each route has one title, canonical and index policy, and private routes never name a private identifier"
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PrizesExplainer, PrizesLead, PrizesLinks } from "../screens/prizes/intro.tsx";
import { HowItWorksPage } from "../screens/public/HowItWorksPage.tsx";
import { RecordTermsPage } from "../screens/public/RecordTermsPage.tsx";
import { extraRouteOf } from "./extraRouteHead.ts";

function pageOf(path: string): ReactNode {
  if (path === "/how-it-works") return <HowItWorksPage />;
  if (path === "/prizes") {
    return (
      <main>
        <h1>Prizes for open-source work</h1>
        <PrizesLead />
        <PrizesExplainer />
        <PrizesLinks />
      </main>
    );
  }
  const route = extraRouteOf(path);
  return route?.kind === "Terms" ? <RecordTermsPage name={route.name} /> : undefined;
}

export function pageText(path: string): string | undefined {
  const page = pageOf(path);
  if (page === undefined) return undefined;
  return renderToStaticMarkup(page)
    .replaceAll(/<(svg|form|button)\b[\s\S]*?<\/\1>/gu, "")
    .replaceAll(/<([a-z][a-z0-9]*)\b[^>]*>/gu, (tag: string, name: string) => {
      const href = name === "a" ? /\shref="[^"]*"/u.exec(tag)?.[0] ?? "" : "";
      return `<${name}${href}>`;
    });
}
