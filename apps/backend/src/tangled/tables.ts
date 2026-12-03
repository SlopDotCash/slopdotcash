// spec/backend/tangledLink.md, "An account identifier links to at most one member and a member to at most one account"; spec/backend/tangledLink.md, "Only a signed-in member starts a link, and only that member's sign-in finishes it"
export const writes = ["tangled_links", "tangled_link_flows"] as const;
