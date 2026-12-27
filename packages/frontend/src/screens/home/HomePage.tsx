// spec/frontend/presentation.md, "Home keeps distinct contribution and report entry points and generic agent setup"; spec/frontend/presentation.md, "Home shows no ranking of contributors"; spec/frontend/presentation.md, "The campaign keeps one stable accessible heading and respects reduced motion"; spec/frontend/presentation.md, "Home offers a Contributor / Maintainer switch whose journey sets the heading, the prompt and every agent's skill address together"; spec/frontend/poolListing.md, "Home shows the listed Featured and Community projects once the funding read settles, Featured as cards and Community ten to a page"; spec/frontend/poolListing.md, "Home opens on the Funded projects, and its All projects view adds each project left out only for its funding, labelled unfunded with no amount"; spec/backend/intakeCap.md, "The lists leave a paused project out, its page says why, and a failed read lists it as before"
import { Button, cn, SegmentedControl, shell } from "@repo/ui";
import { Plus } from "lucide-react";
import { emptyProjectsText, type ProjectsView, projectsViewChanges, projectsViewHeading, showsNoProjects } from "../../../gen/frontend__poolListing.ts";
import { audienceChanges, type HomeAudience } from "../../../gen/frontend__presentation.ts";
import type { PoolRead } from "../../../gen/frontend__projections.ts";
import { readShowsRows } from "../../../gen/ui__status.ts";
import { pageOrigin } from "../../platform/environment.ts";
import type { PageRuntime } from "../../app/runtime.vibe";
import { navigateWithin, useAddress } from "../../app/useAddress.ts";
import { journeyAddress, journeyOf, journeys } from "./audience.ts";
import { CampaignHeading } from "./CampaignHeading.tsx";
import { CommunityRows } from "./CommunityRows.tsx";
import { InstallPanel } from "./InstallPanel.tsx";
import { homeProjects, homeSections, type ListedProject, projectsViewAddress, projectsViewAt, projectsViews, type Shown } from "./listing.ts";
import { ListedRead, ProjectGrid, sectionHeading, sectionLead, sectionTitle, tierNote, tierTitle } from "./ProjectCards.tsx";
import { copyText } from "./prompt.vibe";
import { SecurityOffers } from "./SecurityOffers.tsx";
import { SponsoredPoolsNotice } from "./SponsoredPoolsNotice.tsx";

export interface HomeReads {
  readonly projects: Shown<ReadonlyArray<ListedProject>>;
  readonly funding: PoolRead;
}

export type ProjectsChoice = {
  view: ProjectsView;
  onView: (view: ProjectsView) => void;
};

export type HomeViewProps = HomeReads & ProjectsChoice & {
  origin: string;
  journey: HomeAudience;
  onJourney: (journey: HomeAudience) => void;
  onCopy: (text: string) => Promise<void>;
};

const journeyLabels = { Contributor: "Contributor", Maintainer: "Maintainer" } as const satisfies Record<HomeAudience, string>;

function JourneySwitch({ journey, onJourney }: Pick<HomeViewProps, "journey" | "onJourney">) {
  return (
    <fieldset aria-label="Choose your Slop journey" className="mb-8 inline-flex min-w-0 max-w-full flex-wrap gap-1 rounded-lg border border-foreground/22 p-1">
      {journeys.map((option) => (
        <Button
          key={option}
          size="sm"
          variant="ghost"
          aria-pressed={option === journey}
          onClick={() => onJourney(option)}
          className="h-11 flex-auto bg-transparent px-4.5 text-sm text-muted-foreground hover:bg-transparent hover:text-foreground aria-pressed:bg-foreground aria-pressed:text-background max-md:px-4.5"
        >
          {journeyLabels[option]}
        </Button>
      ))}
    </fieldset>
  );
}

const projectsViewLabels = { FundedProjects: "Funded", AllProjects: "All projects" } as const satisfies Record<ProjectsView, string>;

const projectsViewOptions = projectsViews.map((option) => ({ value: option, label: projectsViewLabels[option] }));

const isProjectsView = (value: string): value is ProjectsView => projectsViews.some((option) => option === value);

function Projects({ projects, funding, view, onView }: HomeReads & ProjectsChoice) {
  const loading = funding === "PoolLoading";
  const listed = readShowsRows(projects.status) && !loading ? projects.value ?? [] : [];
  const { featured, community } = homeSections(listed, view);
  const heading = projectsViewHeading(community.length);
  return (
    <section id="projects" aria-labelledby="home-projects-title" className="py-24">
      <div className={sectionHeading}>
        <h2 id="home-projects-title" className={sectionTitle}>
          Projects
        </h2>
        <Button asChild>
          <a href="/projects/new">
            <Plus aria-hidden /> Add a project
          </a>
        </Button>
      </div>
      <p className={sectionLead}>Contributors may not know your project exists. List it here so they can find it.</p>
      <ListedRead read={projects} loading={loading}>
        {showsNoProjects(funding, featured.length + community.length) ? <p className={tierNote}>{emptyProjectsText(view, homeProjects(listed, "AllProjects").length)}</p> : null}
        {featured.length > 0 ? (
          <section aria-labelledby="featured-projects">
            <h3 id="featured-projects" className={tierTitle}>
              Featured
            </h3>
            <ProjectGrid projects={featured} />
          </section>
        ) : null}
      </ListedRead>
      <section aria-labelledby={heading ? "community-projects" : undefined} className={featured.length > 0 ? "mt-12" : undefined}>
        <div className="mb-5 flex flex-wrap gap-2">
          {heading ? (
            <h3 id="community-projects" className="flex items-center text-2xl font-bold tracking-tighter text-muted-foreground normal-case sm:text-4xl md:text-5xl">
              {heading}
            </h3>
          ) : null}
          <SegmentedControl
            aria-label="Choose which projects to list"
            options={projectsViewOptions}
            value={view}
            onValueChange={(value) => isProjectsView(value) && onView(value)}
            className="ml-auto max-sm:*:px-1"
          />
        </div>
        <CommunityRows key={view} projects={community} />
      </section>
    </section>
  );
}

function PrizeEntry() {
  return (
    <section id="prizes" aria-labelledby="home-prizes-title">
      <div className={sectionHeading}>
        <h2 id="home-prizes-title" className={sectionTitle}>
          Prizes
        </h2>
        <Button asChild>
          <a href="/prizes">
            <Plus aria-hidden /> Start a prize
          </a>
        </Button>
      </div>
      <p className={cn(sectionLead, "mb-0")}>Put up a prize for open-source work. It is split by the work maintainers merged, or goes to the winners you name.</p>
    </section>
  );
}

export function HomeView({ projects, funding, view, onView, origin, journey, onJourney, onCopy }: HomeViewProps) {
  return (
    <>
      <SponsoredPoolsNotice />
      <main className={cn(shell, "flex-1")}>
        <section className="flex flex-col items-start pt-12 pb-18 lg:pt-13 lg:pb-23 xl:pt-18 xl:pb-32">
          <JourneySwitch journey={journey} onJourney={onJourney} />
          <CampaignHeading key={`heading ${journey}`} journey={journey} />
          <InstallPanel key={`install ${journey}`} journey={journey} origin={origin} onCopy={onCopy} />
        </section>
        <SecurityOffers projects={projects} />
        <PrizeEntry />
        <Projects projects={projects} funding={funding} view={view} onView={onView} />
      </main>
    </>
  );
}

export type HomePageProps = HomeReads & {
  runtime: PageRuntime;
};

export function HomeHero({ runtime }: { runtime?: PageRuntime }) {
  const journey = journeyOf(new URL(useAddress(), "https://slop.invalid"));
  const onJourney = (chosen: HomeAudience) => {
    if (!audienceChanges(journey, chosen)) return;
    navigateWithin(journeyAddress(new URL(location.href), chosen).toString());
  };
  const onCopy = (text: string) =>
    runtime !== undefined
      ? runtime.runPromise(copyText(text))
      : typeof navigator !== "undefined" && navigator.clipboard !== undefined
        ? navigator.clipboard.writeText(text)
        : Promise.resolve();
  return (
    <section className="flex flex-col items-start pt-12 pb-18 lg:pt-13 lg:pb-23 xl:pt-18 xl:pb-32">
      <JourneySwitch journey={journey} onJourney={onJourney} />
      <CampaignHeading key={`heading ${journey}`} journey={journey} />
      <InstallPanel key={`install ${journey}`} journey={journey} origin={pageOrigin()} onCopy={onCopy} />
    </section>
  );
}

export function HomePage({ runtime, ...reads }: HomePageProps) {
  const address = new URL(useAddress(), "https://slop.invalid");
  const journey = journeyOf(address);
  const view = projectsViewAt(address);
  const onJourney = (chosen: HomeAudience) => {
    if (!audienceChanges(journey, chosen)) return;
    navigateWithin(journeyAddress(new URL(location.href), chosen).toString());
  };
  const onView = (chosen: ProjectsView) => {
    if (!projectsViewChanges(view, chosen)) return;
    navigateWithin(projectsViewAddress(new URL(location.href), chosen).toString());
  };
  return <HomeView {...reads} view={view} onView={onView} origin={pageOrigin()} journey={journey} onJourney={onJourney} onCopy={(text) => runtime.runPromise(copyText(text))} />;
}
