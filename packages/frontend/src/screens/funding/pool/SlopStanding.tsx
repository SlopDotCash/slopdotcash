// spec/frontend/fundPool.md, "A project that is not on Slop tells its owner what is missing and anybody else only that it is not here"
import { Alert } from "@repo/ui";
import { onSlopRuleRuns, onSlopStartsAtHours } from "../../../../gen/backend__listing.ts";
import { type PoolKind, comesOffSlopOwnerText, newProjectOwnerText, notOnSlopOwnerText, slopStanding } from "../../../../gen/frontend__fundPool.ts";
import type { ListingFacts } from "../../../../gen/frontend__poolListing.ts";

const hourMs = 3_600_000;
export const onSlopStartDay = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(onSlopStartsAtHours * hourMs);

/** @throws {never} */
function hoursAt(nowMs: number): number {
  return Math.floor(nowMs / hourMs);
}

/** @throws {never} */
export function slopStandingText(facts: ListingFacts, nowMs: number): string | undefined {
  const standing = slopStanding(facts, hoursAt(nowMs));
  return standing === "NotOnSlop" ? notOnSlopOwnerText : standing === "ComesOffSlop" ? `From ${onSlopStartDay}, ${comesOffSlopOwnerText}` : undefined;
}

/** @throws {never} */
export function newProjectText(nowMs: number): string {
  return onSlopRuleRuns(hoursAt(nowMs)) ? newProjectOwnerText : `From ${onSlopStartDay}: ${newProjectOwnerText}`;
}

/** @throws {never} */
export function startsOffSlop(kind: PoolKind, nowMs: number): boolean {
  return kind === "OwnMonthlyPool" && onSlopRuleRuns(hoursAt(nowMs));
}

export type SlopStandingProps = {
  facts: ListingFacts;
  nowMs: number;
  fundHref?: string;
};

export function SlopStanding({ facts, nowMs, fundHref }: SlopStandingProps) {
  const text = slopStandingText(facts, nowMs);
  return text === undefined ? null : (
    <Alert variant="warn">
      <p>
        {text}
        {fundHref === undefined ? null : (
          <>
            {" "}
            <a href={fundHref} className="text-primary underline underline-offset-4">
              Fund it
            </a>
          </>
        )}
      </p>
    </Alert>
  );
}
