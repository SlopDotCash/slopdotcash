// spec/frontend/presentation.md, "Home keeps distinct contribution and report entry points and generic agent setup"; spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"; spec/ui/status.md, "Read states show loading, emptiness, staleness and failure differently"
import { Button, cn, ProjectCard, Skeleton, Status } from "@repo/ui";
import { Plus, Shield } from "lucide-react";
import { securityBountyAmountLabel } from "../../kernels/rewardSummary.ts";
import { bountyFundingLabel, eligibilityWord, imageOf, type ListedProject, offerHref, openOffers, type Shown } from "./listing.ts";
import { ListedRead, projectGrid, sectionHeading, sectionLead, sectionTitle, tierNote } from "./ProjectCards.tsx";

export type SecurityOffersProps = {
  projects: Shown<ReadonlyArray<ListedProject>>;
};

const bountyMark = (
  <span role="img" aria-label="Security bounty" title="Security bounty">
    <Shield aria-hidden size={22} />
  </span>
);

function OfferCards({ offers }: { offers: ReadonlyArray<ListedProject> }) {
  return (
    <ul className={projectGrid}>
      {offers.flatMap((project) => {
        const terms = project.securityBounty;
        if (!terms) return [];
        return [
          <li key={project.id} className="flex">
            <ProjectCard className="flex-1" lazy name={project.name} image={imageOf(project)} icon={bountyMark} amount={securityBountyAmountLabel(terms)} unit={`/ ${eligibilityWord(terms)}`} tags={terms.funding.state === "pledged" ? <Status badge presentation={{ tone: "Caution", icon: "Clock", label: bountyFundingLabel(terms) }} /> : undefined}>
              <a href={offerHref(project)} />
            </ProjectCard>
          </li>,
        ];
      })}
    </ul>
  );
}

export function SecurityOffers({ projects }: SecurityOffersProps) {
  const offers = openOffers(projects.value ?? []);
  return (
    <section id="security-bounties" aria-labelledby="home-security-title" className="pb-24">
      <div className={sectionHeading}>
        <h2 id="home-security-title" className={sectionTitle}>
          Security bounties
        </h2>
        <Button asChild>
          <a href="/projects/new">
            <Plus aria-hidden /> Add a bounty
          </a>
        </Button>
      </div>
      <p className={sectionLead}>
        Private security reports for your repo, without the junk.{" "}
        <a href="/secure-your-repo" className="text-primary underline underline-offset-4 hover:decoration-2">
          Set it up free
        </a>
      </p>
      <ListedRead read={projects} skeleton={<Skeleton label="Loading security bounties" className="h-6 w-64 max-w-full" />}>
        {offers.length > 0 ? (
          <OfferCards offers={offers} />
        ) : (
          <p className={cn(tierNote, "mb-0")}>
            No open bounties.{" "}
            <a href="#projects" className="text-primary underline underline-offset-4 hover:decoration-2">
              Report privately
            </a>{" "}
            on any project.
          </p>
        )}
      </ListedRead>
    </section>
  );
}
