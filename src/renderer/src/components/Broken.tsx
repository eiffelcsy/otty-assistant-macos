import { Component, type ReactNode } from 'react'

/** A page that throws while drawing draws nothing, and main writes it down and opens the window again. */
export class Broken extends Component<{ children: ReactNode }, { broke: boolean }> {
  state = { broke: false }

  static getDerivedStateFromError() {
    return { broke: true }
  }

  componentDidCatch(error: unknown) {
    const { message, stack } = error instanceof Error ? error : new Error(String(error))
    window.otty.windowBroke(message.slice(0, 500), (stack ?? '').slice(0, 4000))
  }

  render() {
    return this.state.broke ? null : this.props.children
  }
}
