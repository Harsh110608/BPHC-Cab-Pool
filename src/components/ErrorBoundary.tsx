import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RefreshCw, ShieldAlert } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

/**
 * Top-level fallback boundary so unexpected runtime errors show a calm recovery card
 * without exposing raw stack traces or crashing into a blank white screen.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Deliberately suppress printing stack traces or user data to client logs.
  }

  private handleReload = () => {
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-[#EBF2EC] text-[#2D3430] dark:bg-[#0D1210] dark:text-[#EEF3EF]">
        <div className="w-full max-w-md rounded-3xl border border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] dark:border-[rgba(169,201,179,0.18)] dark:bg-[#171D20] p-6 shadow-xl text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E1ECE4] text-[#46604E] dark:bg-[#222B27] dark:text-[#88B899]">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-bold tracking-tight">Something tripped up</h1>
            <p className="text-sm text-[#5E6B63] dark:text-[#9AA8A0]">
              We hit an unexpected glitch. Tap below to reload BPHC Cab Pool cleanly.
            </p>
          </div>
          <button
            type="button"
            onClick={this.handleReload}
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#46604E] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#3A5141] dark:bg-[#4E745B] dark:hover:bg-[#5E886C]"
          >
            <RefreshCw className="h-4 w-4" />
            Reload App
          </button>
        </div>
      </div>
    );
  }
}
