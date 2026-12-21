import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Error inesperado al cargar la interfaz.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('TwoStock ErrorBoundary:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#111215] text-[#F4F6F9] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#16181D] border border-[#282C35] rounded-xl p-6 space-y-4">
            <h1 className="font-display text-[19px] font-semibold">
              No se pudo iniciar TwoStock
            </h1>
            <p className="text-[13px] text-[#98A1B0] font-mono break-words bg-[#111215] border border-[#232730] rounded-lg p-3">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-lg text-[13px] font-semibold text-[#0B0D11] brand-gradient-bg hover:opacity-90"
            >
              Recargar página
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
