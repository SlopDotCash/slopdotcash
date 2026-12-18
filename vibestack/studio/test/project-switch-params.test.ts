import { describe, expect, it } from "vitest";
import { projectSearch } from "../src/page/TopBar.tsx";

describe("projectSearch", () => {
  it("keeps the other parameters when switching project", () => {
    expect(projectSearch("?view=states&project=old&proto=home.html", "new")).toBe("?view=states&project=new&proto=home.html");
  });
  it("adds the project when none is named", () => {
    expect(projectSearch("?view=specs", "new")).toBe("?view=specs&project=new");
  });
});
