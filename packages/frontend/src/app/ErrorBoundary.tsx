// spec/frontend/projections.md, "Interface capability requirements survive responsive and accessibility modes"
import { Button, cn, PageHeader, shell } from "@repo/ui";
import { Component, type ReactNode } from "react";

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean; seen: ReactNode }> {
  override state = { failed: false, seen: this.props.children };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  static getDerivedStateFromProps(props: { children: ReactNode }, state: { failed: boolean; seen: ReactNode }) {
    return props.children === state.seen ? null : { failed: false, seen: props.children };
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main role="alert" className={cn(shell, "flex flex-col items-start gap-4 py-8")}>
        <PageHeader title="Something broke" />
        <Button onClick={() => this.setState({ failed: false })}>Try again</Button>
      </main>
    );
  }
}
