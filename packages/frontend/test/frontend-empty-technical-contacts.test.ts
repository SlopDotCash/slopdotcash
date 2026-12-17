import { describe, expect, it } from "vitest";
import { contacts } from "../src/screens/security/settings/editor.ts";
describe("empty technical contacts", () => {
  it("an empty technical approver list falls back to the actor", () => {
    const project = (technical: unknown) => ({ existing: { terms: { approvers: { technical } } } }) as never;
    expect(contacts(project([]), { githubLogin: "owner" })).toEqual(["owner"]);
    expect(contacts(project([{ githubLogin: "tech" }]), { githubLogin: "owner" })).toEqual(["tech"]);
  });
});
