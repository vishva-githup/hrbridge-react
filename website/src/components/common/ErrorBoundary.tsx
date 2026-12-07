// If a page crashes, show a readable message (instead of a blank white page) and log the real error.
// Open the browser console (F12) to see the full details.
import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'

interface State { error: Error | null }

export default class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Page crashed:', error, info.componentStack)
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <main className="container error-page">
        <h1 className="page-title">Something went wrong</h1>
        <p>This page could not be shown. Please go back and try again.</p>
        <pre>{this.state.error.message}</pre>
        <a className="btn btn-inline" href="/">Go to home page</a>
      </main>
    )
  }
}
