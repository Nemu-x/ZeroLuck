import { Component, type ReactNode } from 'react';

/** Shows something simpler if its content breaks or cannot be loaded. */
export class Fallback extends Component<{ to: ReactNode; children: ReactNode }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? this.props.to : this.props.children;
  }
}
