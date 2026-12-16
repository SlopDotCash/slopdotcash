import { describe, expect, it } from "vitest";
import { invokedTasks } from "../../tasks.ts";

describe("invokedTasks", () => {
  it("does not read a --global-deps value as a task", () => {
    expect(invokedTasks(["check", "--global-deps", ".env", "lint"])).toEqual(["check", "lint"]);
    expect(invokedTasks(["check", "--global-deps=.env", "lint"])).toEqual(["check", "lint"]);
    expect(invokedTasks(["check", "--", "lint"])).toEqual(["check"]);
  });
});
