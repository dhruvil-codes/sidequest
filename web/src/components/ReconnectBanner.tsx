import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from '@/components/quartz/ui/alert';
import { Button } from '@/components/quartz/ui/button';

export function ReconnectBanner({ show }: { show: boolean }) {
  if (!show) return null;

  return (
    <Alert status="warn" placement="page" data-testid="reconnect-banner">
      <AlertTitle>Context.dev connection expired</AlertTitle>
      <AlertDescription>
        Your Context.dev connection expired. Reconnect to keep syncing.
      </AlertDescription>
      <AlertAction>
        <Button
          variant="secondary"
          size="sm"
          nativeButton={false}
          role="link"
          render={<a href="/auth/context/start" />}
        >
          Reconnect Context.dev
        </Button>
      </AlertAction>
    </Alert>
  );
}
