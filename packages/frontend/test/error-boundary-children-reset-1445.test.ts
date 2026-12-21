import { describe, expect, it } from "vitest";
import { ErrorBoundary } from "../src/app/ErrorBoundary.tsx";

describe("ErrorBoundary", () => {
  it("clears the failure when different children arrive", () => {
    const boundary = new ErrorBoundary({ children: "broken page" });
    const failed = { ...boundary.state, ...ErrorBoundary.getDerivedStateFromError() };
    expect(ErrorBoundary.getDerivedStateFromProps({ children: "next page" }, failed)).toEqual({ failed: false, seen: "next page" });
  });
  it("keeps the failure for the same children", () => {
    const boundary = new ErrorBoundary({ children: "broken page" });
    const failed = { ...boundary.state, ...ErrorBoundary.getDerivedStateFromError() };
    expect(ErrorBoundary.getDerivedStateFromProps({ children: "broken page" }, failed)).toBeNull();
  });
});
