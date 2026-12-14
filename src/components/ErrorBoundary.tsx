import { Component, type ReactNode } from 'react'

interface State {
  failed: boolean
}

/** If something unexpected breaks while rendering, show a calm message instead of a blank page. */
export default class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="mx-auto max-w-xl px-5 py-16">
        <h1 className="font-doc text-3xl text-ink">Something went wrong</h1>
        <p className="mt-3 text-lg text-ink-soft">The page hit an unexpected problem. Your text was not sent anywhere because of it. Reload the page and try again.</p>
        <button type="button" onClick={() => window.location.reload()} className="mt-6 rounded-md bg-brand px-6 py-3 font-semibold text-white hover:bg-brand-dark">
          Reload the page
        </button>
      </main>
    )
  }
}
