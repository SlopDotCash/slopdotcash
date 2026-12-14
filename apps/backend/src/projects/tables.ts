// spec/backend/projects.md, "A project is one row of immutable revisions and separate application records"; spec/backend/projectRegistry.md, "Each permanent repository id and each path key belongs to at most one project"; spec/backend/mergeActivity.md, "A success replaces the values; a failure keeps them with their date"
import { writes as mergeActivity } from "./mergeActivity/tables.ts";
import { writes as wantedItems } from "./wantedItems/tables.ts";

export const writes = ["projects", "project_revisions", "project_revision_kinds", "project_repositories", "project_applications", "project_arrivals", ...mergeActivity, ...wantedItems] as const;
