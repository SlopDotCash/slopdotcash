// spec/frontend/navigation.md, "Every existing product route is one Page and only private destinations need an account"; spec/frontend/routes.md, "Each route has one title, canonical and index policy, and private routes never name a private identifier"
import { cn, PageHeader, shell } from "@repo/ui";

export function NewPrizePage() {
  return (
    <main className={cn(shell, "flex min-h-[70vh] flex-1 flex-col gap-8 pt-9 pb-18")}>
      <PageHeader title="Start a prize pot" />
    </main>
  );
}
