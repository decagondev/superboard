import { Component, type ErrorInfo, type ReactNode } from "react";

type Props = {
  children: ReactNode;
  /** When any value changes, a caught error is cleared (e.g. navigating to another board). */
  resetKeys?: ReadonlyArray<unknown>;
  /** "page" fills the screen (root boundary); "section" is a compact inline fallback. */
  variant?: "page" | "section";
  onError?: (error: Error, info: ErrorInfo) => void;
};

type State = { error: Error | null };

const sameKeys = (a: ReadonlyArray<unknown> = [], b: ReadonlyArray<unknown> = []) =>
  a.length === b.length && a.every((v, i) => Object.is(v, b[i]));

/** Catches render errors so one broken view never blanks the whole app. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("UI error caught by ErrorBoundary:", error, info.componentStack);
    this.props.onError?.(error, info);
  }

  componentDidUpdate(prev: Props) {
    if (this.state.error && !sameKeys(prev.resetKeys, this.props.resetKeys)) {
      this.setState({ error: null });
    }
  }

  private reset = () => this.setState({ error: null });

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    const page = this.props.variant !== "section";
    return (
      <div
        role="alert"
        data-testid="error-boundary"
        className={
          page
            ? "flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-950 px-6 text-center text-slate-100"
            : "flex flex-col items-start gap-3 rounded-xl border border-rose-500/40 bg-rose-950/40 p-5 text-slate-100"
        }
      >
        <h2 className="text-lg font-semibold">Something went wrong</h2>
        <p className="max-w-md text-sm text-slate-300">
          This part of Superboard hit an unexpected error. Your data is safe; try again, or reload the page if it keeps happening.
        </p>
        <details className="max-w-full text-left text-xs text-slate-400">
          <summary className="cursor-pointer">Technical details</summary>
          <pre className="mt-1 max-w-full overflow-auto rounded bg-slate-900 p-2 whitespace-pre-wrap text-rose-300">
            {error.message}
          </pre>
        </details>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={this.reset}
            className="rounded-lg bg-sky-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-sky-500"
          >
            Try again
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-lg border border-slate-600 px-3 py-1.5 text-sm text-slate-200 hover:bg-slate-800"
          >
            Reload page
          </button>
        </div>
      </div>
    );
  }
}
