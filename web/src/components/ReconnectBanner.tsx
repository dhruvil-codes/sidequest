import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from '@/components/quartz/ui/alert';
import { Button } from '@/components/quartz/ui/button';
import { ContextDevLogo } from './ContextDevLogo';

export function ReconnectBanner({ show }: { show: boolean }) {
  if (!show) return null;

  return (
    <Alert status="warn" placement="page" data-testid="reconnect-banner">
      <AlertTitle>Context.dev connection expired</AlertTitle>
      <AlertDescription>
        Your Context.dev connection expired. Reconnect to keep syncing live opportunities.
      </AlertDescription>
      <AlertAction>
        <Button
          variant="secondary"
          size="sm"
          nativeButton={false}
          role="link"
          className="context-connect-btn"
          render={<a href="/auth/context/start" />}
        >
          <ContextDevLogo className="h-3 w-auto" />
          <span>Reconnect Context.dev</span>
        </Button>
      </AlertAction>
    </Alert>
  );
}
