// spec/frontend/fundPool.md, "A project that is not on Slop tells its owner what is missing and anybody else only that it is not here"
import { NotFound } from "@repo/ui";
import type { ReactNode } from "react";
import { notOnSlopTitle } from "../../gen/frontend__fundPool.ts";
import { NotFoundHead } from "./notFoundHead.ts";

export type NotOnSlopProps = {
  className?: string;
  children?: ReactNode;
};

export function NotOnSlop({ className, children }: NotOnSlopProps) {
  return (
    <NotFound title={notOnSlopTitle} className={className}>
      <NotFoundHead />
      {children}
    </NotFound>
  );
}

export function FundItLink({ segment }: { segment: string }) {
  return (
    <p>
      Is this your project?{" "}
      <a href={`/projects/${encodeURIComponent(segment)}/fund`} className="text-primary underline underline-offset-4">
        Fund it
      </a>
    </p>
  );
}
