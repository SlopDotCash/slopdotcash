// spec/frontend/presentation.md, "Setup readiness shows authority, Slopbot, security and funding separately"; spec/backend/projects.md, "An applicant cancels a pending application or update without GitHub access"
import type { PageProps } from "../../../app/pages.ts";
import { ProposalPage } from "../proposal/ProposalPage.tsx";
import { PendingApplications } from "./PendingApplications.tsx";
import { StartedSetup } from "./StartedSetup.tsx";

export function NewProjectPage(props: PageProps) {
  return (
    <ProposalPage
      {...props}
      pendingApplications={<PendingApplications runtime={props.runtime} />}
      setupStatus={(created) => <StartedSetup runtime={props.runtime} projectId={created.projectId} actorId={created.actorId} initial={created.setup} pool={created.pool} offered={created.pool.amountSaved} />}
    />
  );
}
