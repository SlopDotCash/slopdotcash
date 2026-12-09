// spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"; spec/frontend/poolListing.md, "Home shows the listed Featured and Community projects once the funding read settles, Featured as cards and Community ten to a page"; spec/frontend/poolListing.md, "Home opens on the Funded projects, and its All projects view adds each project left out only for its funding, labelled unfunded with no amount"; spec/frontend/projections.md, "Listings tag a positive current amount as Vaulted, Promised or Configured, and say when it is not vaulted"; spec/frontend/views.md, "A published maintainer share shows this month's share, and next month's while a change waits"; spec/ui/status.md, "Read states show loading, emptiness, staleness and failure differently"; spec/frontend/registry.md, "A page that acts on a project manifest needs a current registry and other pages show the last good registry labelled stale"
import { DataState, ProjectCard, Skeleton, Status, type StatusProps } from "@repo/ui";
import type { ReactNode } from "react";
import { readShowsRows } from "../../../gen/ui__status.ts";
import { unfundedTagText } from "../../../gen/frontend__poolListing.ts";
import { type CardReward, type CardTag, homeCardView, homeDescription, imageOf, type ListedProject, type Shown } from "./listing.ts";

export const sectionHeading = "mb-12 flex flex-wrap items-center justify-between gap-6";
export const sectionTitle = "m-0 max-w-200 text-title font-extrabold tracking-tighter text-foreground uppercase lg:text-title-lg xl:text-title-xl";
export const tierTitle = "mb-5 text-copy leading-page font-bold text-muted-foreground normal-case";
export const tierNote = "-mt-3 mb-5 text-sm text-muted-foreground";

export const projectGrid = "grid grid-cols-[repeat(auto-fill,minmax(min(100%,21.25rem),1fr))] gap-5";

export type MergeLine = (project: ListedProject) => string | null;

const tagPresentations = {
  Vaulted: { tone: "Positive", icon: "Check", label: "Vaulted" },
  Promised: { tone: "Caution", icon: "Alert", label: "Promised" },
  Configured: { tone: "Neutral", icon: "Dot", label: "Configured" },
  Unfunded: { tone: "Neutral", icon: "Slash", label: unfundedTagText },
} as const satisfies Record<CardTag, StatusProps["presentation"]>;

export type ListedReadProps = {
  read: Shown<unknown>;
  loading?: boolean;
  children: ReactNode;
  skeleton?: ReactNode;
};

export function ListedRead({ read, loading = false, children, skeleton }: ListedReadProps) {
  const placeholder = skeleton ?? <Skeleton shape="cards" label="Loading projects" />;
  if (readShowsRows(read.status)) return loading ? placeholder : <div data-ui-reveal="">{children}</div>;
  return read.status === "Loading" || read.status === "Idle" ? placeholder : <DataState status={read.status} onRetry={read.onRetry} />;
}

export function FundingTags({ reward }: { reward: CardReward }) {
  return reward.tag ? (
    <>
      <Status badge presentation={tagPresentations[reward.tag]} />
      {reward.warning ? <span className="font-bold text-muted-foreground">{reward.warning}</span> : null}
    </>
  ) : null;
}

export type ProjectGridProps = {
  projects: ReadonlyArray<ListedProject>;
};

export function ProjectGrid({ projects }: ProjectGridProps) {
  return (
    <ul className={projectGrid}>
      {projects.map((project) => {
        const { reward, lines, href } = homeCardView(project);
        return (
          <li key={project.id} className="flex">
            <ProjectCard
              className="flex-1"
              name={project.name}
              image={imageOf(project)}
              description={homeDescription(project.description)}
              amount={reward.amount}
              unit={reward.unit}
              tags={<FundingTags reward={reward} />}
              lines={lines.length > 0 ? lines.map((line) => <small key={line}>{line}</small>) : undefined}
            >
              <a href={href} />
            </ProjectCard>
          </li>
        );
      })}
    </ul>
  );
}
