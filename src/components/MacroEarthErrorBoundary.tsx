import { Component, type ReactNode } from 'react';

interface MacroEarthErrorBoundaryProps {
  children: ReactNode;
}

interface MacroEarthErrorBoundaryState {
  failed: boolean;
}

export class MacroEarthErrorBoundary extends Component<MacroEarthErrorBoundaryProps, MacroEarthErrorBoundaryState> {
  state: MacroEarthErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(): MacroEarthErrorBoundaryState {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return <div className="andros-macro-network andros-macro-network--unavailable" aria-hidden="true" />;
    }

    return this.props.children;
  }
}
