// spec/frontend/fundPool.md, "Story: Fund a pool one step at a time"
import { cn, PageHeader, shell } from "@repo/ui";
import type { RegisteredPage } from "../../../app/pages.ts";

const page = cn(shell, "flex-1 py-8");

export const FundPoolPage: RegisteredPage = () => (
  <main className={page}>
    <PageHeader title="Fund this pool" />
  </main>
);
