import { Component } from "react";

/** Drops its children if they fail, so a decorative chunk can never take the page down with it. */
export class Optional extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? null : this.props.children; }
}
