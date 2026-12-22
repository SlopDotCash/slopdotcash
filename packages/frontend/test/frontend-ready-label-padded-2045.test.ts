// spec/frontend/readyLabelForm.md, "The control starts off with the defaults when nothing is saved, saves only bounded settings while on, and keeps the owner's numbers when turned off"
import { describe, expect, it } from "vitest";
import { draftOf, pathsOf, readyErrors } from "../src/screens/setup/update/readyLabel.ts";

const draft = (padded: boolean) => padded
  ? { " readyLabel ": " TRUE ", readyApprovals: " 2 ", readyMaxLines: " 100 ", readyMaxFiles: " 10 ", readyProtectedPaths: " src \n src \n docs " }
  : { readyLabel: "true", readyApprovals: "2", readyMaxLines: "100", readyMaxFiles: "10", readyProtectedPaths: "src\ndocs" };

describe("ready-label draft recording spelling", () => {
  it("saves a padded draft the same as an ordinary one", () => {
    expect(draftOf(draft(true) as never)).toEqual(draftOf(draft(false) as never));
    expect(draftOf(draft(false) as never).enabled).toBe(true);
    expect(draftOf(draft(false) as never).protectedPaths).toHaveLength(2);
    expect(pathsOf(" src \n\n src \n docs ")).toEqual(["src", "docs"]);
  });

  it("still saves an off or unknown word as off and reports a padded zero", () => {
    expect(draftOf({ ...draft(false), readyLabel: " FALSE " } as never).enabled).toBe(false);
    expect(draftOf({ ...draft(false), readyLabel: " yes " } as never).enabled).toBe(false);
    expect(readyErrors({ ...draft(false), readyApprovals: " 0 " } as never).readyApprovals).toBeDefined();
  });
});
