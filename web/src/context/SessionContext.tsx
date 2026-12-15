import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import type { AccountSummaryDTO, UsageDTO } from '../../../shared/types';
import { disconnectAccount, fetchMe } from '../lib/api';

export interface SessionState {
  loading: boolean;
  authenticated: boolean;
  demoMode: boolean;
  account: AccountSummaryDTO | null;
  usage: UsageDTO | null;
  refreshSession: () => Promise<void>;
  setUsage: (usage: UsageDTO | null) => void;
  markNeedsReconnect: () => void;
  disconnect: () => Promise<void>;
}

const SessionContext = createContext<SessionState | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [demoMode, setDemoMode] = useState(false);
  const [account, setAccount] = useState<AccountSummaryDTO | null>(null);
  const [usage, setUsage] = useState<UsageDTO | null>(null);

  const refreshSession = useCallback(async () => {
    try {
      const me = await fetchMe();
      setAuthenticated(me.authenticated);
      setDemoMode(me.demoMode);
      setAccount(me.account);
      setUsage(me.usage);
    } catch {
      setAuthenticated(false);
      setAccount(null);
      setUsage(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const markNeedsReconnect = useCallback(() => {
    setAccount((prev) => (prev ? { ...prev, needsReconnect: true } : prev));
  }, []);

  const disconnect = useCallback(async () => {
    await disconnectAccount();
    setAuthenticated(false);
    setAccount(null);
    setUsage(null);
  }, []);

  return (
    <SessionContext.Provider
      value={{
        loading,
        authenticated,
        demoMode,
        account,
        usage,
        refreshSession,
        setUsage,
        markNeedsReconnect,
        disconnect,
      }}
    >
      {children}
    </SessionContext.Provider>
  );
}

export function useSession(): SessionState {
  const ctx = useContext(SessionContext);
  if (!ctx) {
    throw new Error('useSession must be used within SessionProvider');
  }
  return ctx;
}
