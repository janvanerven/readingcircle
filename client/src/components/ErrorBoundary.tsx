import { Component, type ReactNode } from 'react';
import { Button, Card, PageTitle } from '@/components/ui';

interface Props { children: ReactNode; }
interface State { hasError: boolean; }

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-canvas p-4">
          <Card className="p-6 sm:p-8 max-w-md text-center space-y-4">
            <PageTitle>Something went wrong</PageTitle>
            <p className="text-muted">An unexpected error occurred. Please refresh the page.</p>
            <Button variant="primary" onClick={() => window.location.reload()}>
              Refresh page
            </Button>
          </Card>
        </div>
      );
    }
    return this.props.children;
  }
}
